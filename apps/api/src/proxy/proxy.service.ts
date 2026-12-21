import { spawn } from 'node:child_process';
import { Readable } from 'node:stream';
import { Inject, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import ffmpegPath from 'ffmpeg-static';
import { isValidObjectId, type Model } from 'mongoose';
import { Session } from '../auth/schemas/session.schema.js';
import { User } from '../auth/schemas/user.schema.js';
import { effectiveAgeRating } from '../common/age-rating.js';
import { Channel } from '../channels/schemas/channel.schema.js';
import { AppException } from '../common/app-exception.js';
import { safeFetch } from '../common/url-safety.js';
import { deriveRawXtreamStreamUrl } from '../sources/xtream-url.js';
import { ENV } from '../config/config.module.js';
import type { EnvConfig } from '../config/env.js';
import { MediaItem } from '../vod/schemas/media-item.schema.js';
import { rewriteHlsManifest } from './hls-rewrite.js';
import { ProxyTokenService, type ProxyTokenPayload } from './proxy-token.service.js';
import { PersonalDataService } from '../users/personal-data.service.js';
import {
  UpstreamTimeoutError,
  bindStreamIdleTimeout,
  readWithTimeout,
} from './upstream-timeout.js';

export type ProxyResult =
  | {
      type: 'manifest';
      status: number;
      body: string;
      contentType: string;
      headers: Record<string, string>;
    }
  | {
      type: 'stream';
      status: number;
      stream: Readable;
      headers: Record<string, string>;
    };

const MAX_MANIFEST_BYTES = 5 * 1024 * 1024;
const UPSTREAM_HEADERS_TIMEOUT_MS = 10_000;
const UPSTREAM_BODY_TIMEOUT_MS = 20_000;
const UPSTREAM_STREAM_IDLE_TIMEOUT_MS = 20_000;
const SEGMENT_CACHE_TTL_MS = 20_000;
const SEGMENT_CACHE_MAX_SEGMENT_BYTES = 14 * 1024 * 1024;
const SEGMENT_CACHE_MAX_TOTAL_BYTES = 80 * 1024 * 1024;

interface CachedSegment {
  body: Buffer;
  contentType: string;
  acceptRanges: string;
  expiresAt: number;
}

@Injectable()
export class ProxyService {
  constructor(
    private readonly tokens: ProxyTokenService,
    @Inject(ENV) private readonly env: EnvConfig,
    @InjectModel(Session.name) private readonly sessionModel: Model<Session>,
    @InjectModel(User.name) private readonly userModel: Model<User>,
    @InjectModel(Channel.name) private readonly channelModel: Model<Channel>,
    @InjectModel(MediaItem.name) private readonly mediaModel: Model<MediaItem>,
    private readonly personalData: PersonalDataService,
  ) {}

  /** Caché en memoria de segmentos HLS para absorber reintentos de hls.js sin castigar al upstream. */
  private readonly segmentCache = new Map<string, CachedSegment>();
  private segmentCacheBytes = 0;

  private segmentCacheKey(url: string, headers: Record<string, string>): string {
    return `${url}|${JSON.stringify(headers)}`;
  }

  private getCachedSegment(key: string): CachedSegment | null {
    const entry = this.segmentCache.get(key);
    if (!entry) return null;
    if (entry.expiresAt <= Date.now()) {
      this.segmentCache.delete(key);
      this.segmentCacheBytes -= entry.body.length;
      return null;
    }
    return entry;
  }

  private putCachedSegment(key: string, segment: CachedSegment): void {
    const previous = this.segmentCache.get(key);
    if (previous) {
      this.segmentCache.delete(key);
      this.segmentCacheBytes -= previous.body.length;
    }
    this.segmentCache.set(key, segment);
    this.segmentCacheBytes += segment.body.length;
    const now = Date.now();
    for (const [entryKey, entry] of this.segmentCache) {
      if (entry.expiresAt <= now) {
        this.segmentCache.delete(entryKey);
        this.segmentCacheBytes -= entry.body.length;
      }
    }
    while (this.segmentCache.size > 12 || this.segmentCacheBytes > SEGMENT_CACHE_MAX_TOTAL_BYTES) {
      const oldest = this.segmentCache.entries().next().value as [string, CachedSegment] | undefined;
      if (!oldest) break;
      this.segmentCache.delete(oldest[0]);
      this.segmentCacheBytes -= oldest[1].body.length;
    }
  }

  private invalidToken(): AppException {
    return new AppException('STREAM_TOKEN_INVALID', 403, 'Token de stream inválido o caducado');
  }

  private async readUpstreamBody<T>(read: () => Promise<T>, controller: AbortController): Promise<T> {
    try {
      return await readWithTimeout(read, controller, UPSTREAM_BODY_TIMEOUT_MS);
    } catch (error) {
      if (error instanceof UpstreamTimeoutError) {
        throw new AppException('UPSTREAM_ERROR', 502, 'El servidor de origen tardó demasiado en responder');
      }
      if (error instanceof AppException) throw error;
      throw new AppException('UPSTREAM_ERROR', 502, 'No se pudo leer la respuesta del servidor de origen');
    }
  }

  /**
   * El token firmado no basta: en cada petición se revalida que la sesión y el usuario
   * siguen activos y que el canal sigue visible/disponible (revocación inmediata).
   */
  private async assertTokenContext(payload: ProxyTokenPayload): Promise<{ flagFfmpeg: boolean }> {
    if (!isValidObjectId(payload.sid) || !isValidObjectId(payload.uid)) throw this.invalidToken();
    const now = new Date();
    const [session, user] = await Promise.all([
      this.sessionModel.findById(payload.sid).select('userId revokedAt expiresAt').lean().exec(),
      this.userModel.findById(payload.uid).select('status expiresAt parentalControl flagFfmpeg').lean().exec(),
    ]);
    if (
      !session ||
      String(session.userId) !== payload.uid ||
      session.revokedAt !== null ||
      new Date(session.expiresAt).getTime() <= now.getTime()
    ) {
      throw this.invalidToken();
    }
    if (
      !user ||
      user.status !== 'active' ||
      (user.expiresAt && new Date(user.expiresAt).getTime() <= now.getTime())
    ) {
      throw this.invalidToken();
    }
    if (payload.l) {
      let localUrl: URL;
      try {
        localUrl = new URL(payload.u);
      } catch {
        throw this.invalidToken();
      }
      const host = localUrl.hostname.toLowerCase();
      const isLoopback = host === '127.0.0.1' || host === 'localhost' || host === '::1' || host === '[::1]';
      if (!isLoopback || !localUrl.pathname.startsWith('/torrent/')) throw this.invalidToken();
    }
    if (payload.ch) {
      if (!isValidObjectId(payload.ch)) throw this.invalidToken();
      let channel = (await this.channelModel
        .findOne({ _id: payload.ch, ownerId: null })
        .select('available isVisible')
        .lean()
        .exec()) as { available?: boolean; isVisible?: boolean } | null;
      if (!channel) {
        const personal = await this.personalData.getPersonal(payload.uid);
        const embedded = personal.channels.find((item) => String(item._id) === payload.ch);
        if (embedded) {
          channel = { available: Boolean(embedded.available), isVisible: Boolean(embedded.isVisible) };
        }
      }
      if (!channel || !channel.available || !channel.isVisible) throw this.invalidToken();
    }
    if (payload.mid) {
      if (!isValidObjectId(payload.mid)) throw this.invalidToken();
      const media = await this.mediaModel
        .findById(payload.mid)
        .select('available isVisible seasons ageRating')
        .lean()
        .exec();
      if (!media || !media.available || !media.isVisible) throw this.invalidToken();
      // Política parental actual: si el contenido está bloqueado, el ticket debe haberse emitido
      // con la versión parental vigente (se incrementa al activar/cambiar límite o PIN).
      const parental = user?.parentalControl as
        | { enabled?: boolean; maxRating?: number; pinVersion?: number }
        | undefined;
      if (parental?.enabled && effectiveAgeRating(media.ageRating ?? null) > (parental.maxRating ?? 12)) {
        if (payload.pv !== (parental.pinVersion ?? 0)) throw this.invalidToken();
      }
      if (payload.eid) {
        const match = /^s(\d+)e(\d+)$/.exec(payload.eid);
        if (!match) throw this.invalidToken();
        const seasonNumber = Number(match[1]);
        const episodeNumber = Number(match[2]);
        const exists = (media.seasons ?? []).some(
          (season) =>
            season.seasonNumber === seasonNumber &&
            season.episodes.some((episode) => episode.episodeNumber === episodeNumber),
        );
        if (!exists) throw this.invalidToken();
      }
    }
    return { flagFfmpeg: Boolean((user as { flagFfmpeg?: boolean }).flagFfmpeg) };
  }

  private buildChildProxyUrl(payload: ProxyTokenPayload, absoluteUrl: string): string {
    const { token } = this.tokens.createToken({
      url: absoluteUrl,
      headers: payload.h,
      userId: payload.uid,
      sessionId: payload.sid,
      channelId: payload.ch ?? null,
      mediaId: payload.mid ?? null,
      episodeId: payload.eid ?? null,
      ...(payload.pv !== undefined ? { parentalVersion: payload.pv } : {}),
      ttlSeconds: Math.max(60, Math.min(this.env.streamChildTokenTtlSeconds, 4 * 60 * 60)),
    });
    return `${this.env.publicApiUrl}/proxy/stream?t=${encodeURIComponent(token)}`;
  }

  /**
   * Transcodifica en directo a H.264/AAC (MPEG-TS) para navegadores que no decodifican
   * el stream original (p. ej. vídeo MPEG-2 en canales SD). Solo se invoca como fallback.
   */
  async startTranscode(token: string): Promise<{ stream: Readable; kill: () => void }> {
    const payload = this.tokens.verifyToken(token);
    const context = await this.assertTokenContext(payload);
    if (!context.flagFfmpeg) {
      throw new AppException(
        'FFMPEG_FORBIDDEN',
        403,
        'La transcodificación no está habilitada para este usuario',
      );
    }
    const inputUrl = deriveRawXtreamStreamUrl(payload.u) ?? payload.u;
    const headers: Record<string, string> = { ...(payload.h ?? {}) };
    const hasUserAgent = Object.keys(headers).some((key) => key.toLowerCase() === 'user-agent');
    if (!hasUserAgent) headers['user-agent'] = 'JoseteV/0.1 (+HLS proxy)';
    let userAgent = 'JoseteV/0.1 (+HLS proxy)';
    const extraHeaders: string[] = [];
    for (const [key, value] of Object.entries(headers)) {
      if (key.toLowerCase() === 'user-agent') userAgent = value;
      else extraHeaders.push(`${key}: ${String(value).replace(/[\r\n]+/g, ' ')}`);
    }
    const binary = process.env.FFMPEG_PATH?.trim() || (typeof ffmpegPath === 'string' ? ffmpegPath : 'ffmpeg');
    const parseBoundedInt = (raw: string | undefined, fallback: number, min: number, max: number): number => {
      const value = Number.parseInt(raw ?? '', 10);
      return Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
    };
    const parseRate = (raw: string | undefined, fallback: string): string => {
      const value = raw?.trim();
      return value && /^\d+[kKmM]?$/.test(value) ? value : fallback;
    };
    const allowedPresets = new Set([
      'ultrafast',
      'superfast',
      'veryfast',
      'faster',
      'fast',
      'medium',
    ]);
    const requestedPreset = process.env.TRANSCODE_PRESET?.trim().toLowerCase() ?? '';
    const preset = allowedPresets.has(requestedPreset) ? requestedPreset : 'veryfast';
    const videoBitrate = parseRate(process.env.TRANSCODE_VIDEO_BITRATE, '4500k');
    const maxRate = parseRate(process.env.TRANSCODE_MAXRATE, '5500k');
    const bufsize = parseRate(process.env.TRANSCODE_BUFSIZE, '9000k');
    const maxWidth = parseBoundedInt(process.env.TRANSCODE_MAX_WIDTH, 1920, 426, 3840);
    const maxHeight = parseBoundedInt(process.env.TRANSCODE_MAX_HEIGHT, 1080, 240, 2160);
    const videoFilter = `scale=w='min(${maxWidth},iw)':h='min(${maxHeight},ih)':force_original_aspect_ratio=decrease,scale=trunc(iw/2)*2:trunc(ih/2)*2`;
    const startSeconds = typeof payload.ss === 'number' && payload.ss > 0 ? payload.ss : null;
    const audioTrack = typeof payload.a === 'number' && Number.isInteger(payload.a) && payload.a >= 0 ? payload.a : 0;
    const args = [
      '-hide_banner',
      '-loglevel',
      'error',
      '-nostdin',
      '-user_agent',
      userAgent,
      ...(extraHeaders.length > 0 ? ['-headers', `${extraHeaders.join('\r\n')}\r\n`] : []),
      ...(startSeconds !== null ? ['-ss', String(startSeconds)] : []),
      '-rw_timeout',
      '20000000',
      '-analyzeduration',
      '3000000',
      '-probesize',
      '3000000',
      '-i',
      inputUrl,
      '-map',
      '0:v:0?',
      '-map',
      audioTrack > 0 ? `0:a:${audioTrack}?` : '0:a:0?',
      '-vf',
      videoFilter,
      '-c:v',
      'libx264',
      '-preset',
      preset,
      '-tune',
      'zerolatency',
      '-pix_fmt',
      'yuv420p',
      '-g',
      '50',
      '-keyint_min',
      '50',
      '-sc_threshold',
      '0',
      '-b:v',
      videoBitrate,
      '-maxrate',
      maxRate,
      '-bufsize',
      bufsize,
      '-c:a',
      'aac',
      '-b:a',
      '128k',
      '-ac',
      '2',
      '-ar',
      '48000',
      '-f',
      'mpegts',
      '-muxdelay',
      '0',
      '-muxpreload',
      '0',
      'pipe:1',
    ];
    const child = spawn(binary, args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    child.stderr.on('data', () => undefined);
    try {
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('ffmpeg no arrancó a tiempo')), 10_000);
        child.once('spawn', () => {
          clearTimeout(timer);
          resolve();
        });
        child.once('error', (error) => {
          clearTimeout(timer);
          reject(error);
        });
      });
    } catch {
      if (child.exitCode === null && !child.killed) child.kill('SIGKILL');
      throw new AppException('TRANSCODE_FAILED', 502, 'No se pudo iniciar la transcodificación del canal');
    }
    const stdout = child.stdout;
    if (!stdout) {
      if (child.exitCode === null && !child.killed) child.kill('SIGKILL');
      throw new AppException('TRANSCODE_FAILED', 502, 'No se pudo iniciar la transcodificación del canal');
    }
    const kill = (): void => {
      if (child.exitCode === null && !child.killed) {
        try {
          child.kill('SIGKILL');
        } catch {
          // Proceso ya terminado.
        }
      }
      if (!stdout.destroyed) stdout.destroy();
    };
    child.once('exit', () => {
      if (!stdout.destroyed) stdout.push(null);
    });
    stdout.once('close', kill);
    return { stream: stdout, kill };
  }

  async handle(token: string, rangeHeader?: string): Promise<ProxyResult> {
    const payload = this.tokens.verifyToken(token);
    await this.assertTokenContext(payload);

    const headers: Record<string, string> = { ...(payload.h ?? {}) };
    if (!Object.keys(headers).some((key) => key.toLowerCase() === 'user-agent')) {
      headers['user-agent'] = 'JoseteV/0.1 (+HLS proxy)';
    }
    let inputPathname = '';
    try {
      inputPathname = new URL(payload.u).pathname.toLowerCase();
    } catch {
      inputPathname = '';
    }
    const cacheable =
      !rangeHeader &&
      (inputPathname.endsWith('.ts') ||
        inputPathname.endsWith('.m4s') ||
        inputPathname.endsWith('.aac'));
    const cacheKey = cacheable ? this.segmentCacheKey(payload.u, headers) : '';
    if (cacheable) {
      const cached = this.getCachedSegment(cacheKey);
      if (cached) {
        return {
          type: 'stream',
          status: 200,
          stream: Readable.from(cached.body),
          headers: {
            'content-type': cached.contentType,
            'content-length': String(cached.body.length),
            'accept-ranges': cached.acceptRanges,
            'cache-control': 'no-store',
          },
        };
      }
    }
    if (rangeHeader) headers.range = rangeHeader;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), UPSTREAM_HEADERS_TIMEOUT_MS);
    let response: Response;
    try {
      response = await safeFetch(
        payload.u,
        { method: 'GET', headers, signal: controller.signal },
        { allowPrivate: this.env.allowPrivateUpstreams || payload.l === true },
      );
    } catch (error) {
      if (error instanceof AppException) throw error;
      throw new AppException('UPSTREAM_ERROR', 502, 'No se pudo contactar con el servidor de origen');
    } finally {
      clearTimeout(timer);
    }

    if (!response.ok) {
      void response.body?.cancel().catch(() => undefined);
      if (response.status === 429) {
        throw new AppException(
          'UPSTREAM_ERROR',
          502,
          'El servidor de origen está limitando las peticiones; inténtalo de nuevo en unos segundos',
          { status: response.status },
        );
      }
      throw new AppException('UPSTREAM_ERROR', 502, 'El servidor de origen respondió con error', {
        status: response.status,
      });
    }

    const finalUrl = response.url || payload.u;
    const contentType = response.headers.get('content-type') ?? 'application/octet-stream';
    let pathname = '';
    try {
      pathname = new URL(finalUrl).pathname.toLowerCase();
    } catch {
      pathname = '';
    }
    const isManifest =
      pathname.endsWith('.m3u8') ||
      pathname.endsWith('.m3u') ||
      contentType.toLowerCase().includes('mpegurl');

    if (isManifest) {
      const text = await this.readUpstreamBody(() => response.text(), controller);
      if (Buffer.byteLength(text, 'utf8') > MAX_MANIFEST_BYTES) {
        throw new AppException('UPSTREAM_ERROR', 502, 'El manifiesto HLS es demasiado grande');
      }
      const body = rewriteHlsManifest(text, finalUrl, (absoluteUrl) =>
        this.buildChildProxyUrl(payload, absoluteUrl),
      );
      return {
        type: 'manifest',
        status: 200,
        body,
        contentType: 'application/vnd.apple.mpegurl; charset=utf-8',
        headers: { 'cache-control': 'no-store' },
      };
    }

    if (!response.body) {
      throw new AppException('UPSTREAM_ERROR', 502, 'El servidor de origen no devolvió contenido');
    }
    if (cacheable && response.status === 200) {
      const declaredLength = Number(response.headers.get('content-length') ?? '');
      if (!Number.isFinite(declaredLength) || declaredLength <= SEGMENT_CACHE_MAX_SEGMENT_BYTES) {
        const body = Buffer.from(await this.readUpstreamBody(() => response.arrayBuffer(), controller));
        if (body.length <= SEGMENT_CACHE_MAX_SEGMENT_BYTES) {
          const acceptRanges = response.headers.get('accept-ranges') ?? 'bytes';
          this.putCachedSegment(cacheKey, {
            body,
            contentType,
            acceptRanges,
            expiresAt: Date.now() + SEGMENT_CACHE_TTL_MS,
          });
          return {
            type: 'stream',
            status: 200,
            stream: Readable.from(body),
            headers: {
              'content-type': contentType,
              'content-length': String(body.length),
              'accept-ranges': acceptRanges,
              'cache-control': 'no-store',
            },
          };
        }
        return {
          type: 'stream',
          status: 200,
          stream: Readable.from(body),
          headers: {
            'content-type': contentType,
            'content-length': String(body.length),
            'accept-ranges': 'bytes',
            'cache-control': 'no-store',
          },
        };
      }
    }
    const stream = Readable.fromWeb(response.body as never);
    const stopIdle = bindStreamIdleTimeout(stream, UPSTREAM_STREAM_IDLE_TIMEOUT_MS, () => {
      controller.abort();
      stream.destroy();
    });
    stream.once('close', stopIdle);
    const outHeaders: Record<string, string> = {
      'content-type': contentType,
      'cache-control': 'no-store',
      'accept-ranges': response.headers.get('accept-ranges') ?? 'bytes',
    };
    const contentLength = response.headers.get('content-length');
    if (contentLength) outHeaders['content-length'] = contentLength;
    const contentRange = response.headers.get('content-range');
    if (contentRange) outHeaders['content-range'] = contentRange;

    return { type: 'stream', status: response.status, stream, headers: outHeaders };
  }
}
