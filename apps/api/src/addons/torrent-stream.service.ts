import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdir, rm } from 'node:fs/promises';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import ffmpegStatic from 'ffmpeg-static';
import WebTorrent, { type Torrent, type TorrentFile } from 'webtorrent';
import { AppException } from '../common/app-exception.js';
import { installWebTorrentPeerHandshakeGuard } from './webtorrent-guard.js';

const METADATA_TIMEOUT_MS = 30_000;
const PROBE_TIMEOUT_MS = 20_000;
const SESSION_IDLE_MS = 60_000;
const SESSION_MAX_AGE_MS = 4 * 60 * 60 * 1000;
const MAX_SESSIONS = 6;
const VIDEO_EXTENSION = /\.(mkv|mp4|m4v|avi|mov|webm|ts|m2ts|mpg|mpeg|wmv|flv)$/i;
const DEFAULT_TRACKERS = [
  'udp://tracker.opentrackr.org:1337/announce',
  'udp://open.stealth.si:80/announce',
  'udp://tracker.torrent.eu.org:451/announce',
  'udp://exodus.desync.com:6969/announce',
  'udp://open.demonii.com:1337/announce',
  'udp://tracker.openbittorrent.com:6969/announce',
  'udp://tracker.coppersurfer.tk:6969/announce',
  'udp://tracker.internetwarriors.net:1337/announce',
  'udp://9.rarbg.to:2710/announce',
  'udp://tracker.cyberia.is:6969/announce',
  'http://tracker.opentrackr.org:1337/announce',
  'https://tracker.torrent.eu.org:443/announce',
  'wss://tracker.openwebtorrent.com',
  'wss://tracker.btorrent.xyz',
];

const SUBTITLE_BITMAP_CODECS = new Set([
  'hdmv_pgs_subtitle',
  'dvd_subtitle',
  'dvb_subtitle',
  'dvb_teletext',
  'xsub',
]);

interface TorrentSession {
  id: string;
  infoHash: string;
  requestedFileIdx: number | null;
  torrent: Torrent;
  file: TorrentFile;
  dir: string;
  url: string;
  createdAt: number;
  lastAccess: number;
  activeRequests: number;
  durationSeconds: number | null;
  audioTracks: string[];
  subtitleTracks: SubtitleTrackInfo[];
  subtitleCache: Map<string, Promise<SubtitleCue[]>>;
  probeSucceeded: boolean;
  probeAttempts: number;
  probePromise: Promise<void> | null;
  lastProbeEndedAt: number;
}

export interface SubtitleTrackInfo {
  index: number;
  lang: string;
  label: string;
}

export interface SubtitleCue {
  start: number;
  end: number;
  text: string;
}

export interface TorrentStreamInput {
  infoHash: string;
  fileIdx?: number;
  trackers?: string[];
}

export interface TorrentStreamInfo {
  id: string;
  url: string;
  durationSeconds: number | null;
  audioTracks: string[];
  subtitleTracks: SubtitleTrackInfo[];
  metadataPending: boolean;
}

export function parseWebVttCues(raw: string, offsetSeconds: number): SubtitleCue[] {
  const normalize = raw.replace(/\r/g, '').replace(/^\uFEFF/, '');
  const blocks = normalize.split(/\n{2,}/);
  const cues: SubtitleCue[] = [];
  const parseTime = (value: string): number | null => {
    const match = /^(?:(\d+):)?(\d{2}):(\d{2})[.,](\d{1,3})$/.exec(value.trim());
    if (!match) return null;
    const hours = Number(match[1] ?? 0);
    const minutes = Number(match[2]);
    const seconds = Number(match[3]);
    const millis = Number(match[4].padEnd(3, '0'));
    return hours * 3600 + minutes * 60 + seconds + millis / 1000;
  };
  for (const block of blocks) {
    const lines = block.split('\n').map((line) => line.trim()).filter(Boolean);
    if (lines.length === 0) continue;
    if (/^(WEBVTT|NOTE|STYLE|REGION)\b/i.test(lines[0] ?? '')) {
      const arrowIndex = lines.findIndex((line) => line.includes('-->'));
      if (arrowIndex < 0) continue;
      lines.splice(0, arrowIndex);
    }
    const arrowIndex = lines.findIndex((line) => line.includes('-->'));
    if (arrowIndex < 0) continue;
    const timing = lines[arrowIndex].split('-->');
    if (timing.length < 2) continue;
    const startValue = parseTime(timing[0] ?? '');
    const endToken = (timing[1] ?? '').trim().split(/\s+/)[0] ?? '';
    const endValue = parseTime(endToken);
    if (startValue === null || endValue === null) continue;
    const text = lines
      .slice(arrowIndex + 1)
      .join('\n')
      .replace(/<[^>]+>/g, '')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .trim();
    if (!text) continue;
    cues.push({
      start: Math.max(0, offsetSeconds + startValue),
      end: Math.max(0, offsetSeconds + endValue),
      text,
    });
  }
  return cues.sort((first, second) => first.start - second.start);
}

const LANGUAGE_LABELS: Record<string, string> = {
  spa: 'Español',
  esp: 'Español',
  es: 'Español',
  eng: 'Inglés',
  en: 'Inglés',
  fre: 'Francés',
  fra: 'Francés',
  fr: 'Francés',
  ger: 'Alemán',
  deu: 'Alemán',
  de: 'Alemán',
  ita: 'Italiano',
  it: 'Italiano',
  por: 'Portugués',
  pt: 'Portugués',
  rus: 'Ruso',
  ru: 'Ruso',
  jpn: 'Japonés',
  ja: 'Japonés',
  ara: 'Árabe',
  ar: 'Árabe',
  cat: 'Catalán',
  eus: 'Euskera',
  baq: 'Euskera',
  glg: 'Gallego',
  zho: 'Chino',
  chi: 'Chino',
  zh: 'Chino',
  kor: 'Coreano',
  ko: 'Coreano',
  pol: 'Polaco',
  pl: 'Polaco',
  tur: 'Turco',
  tr: 'Turco',
  ukr: 'Ucraniano',
  uk: 'Ucraniano',
  swe: 'Sueco',
  sv: 'Sueco',
  nor: 'Noruego',
  no: 'Noruego',
  dan: 'Danés',
  da: 'Danés',
  dut: 'Neerlandés',
  nld: 'Neerlandés',
  nl: 'Neerlandés',
  hin: 'Hindi',
  hi: 'Hindi',
};

function languageLabel(raw: string | null | undefined, kind: 'audio' | 'subtitle', index: number): string {
  const code = (raw ?? '').trim().toLowerCase();
  const language = code ? LANGUAGE_LABELS[code] ?? code.toUpperCase() : '';
  const base = language || (kind === 'audio' ? `Audio ${index + 1}` : `Subtítulos ${index + 1}`);
  return base;
}

@Injectable()
export class TorrentStreamService implements OnModuleDestroy {
  private readonly logger = new Logger(TorrentStreamService.name);
  private client: WebTorrent | null = null;
  private server: Server | null = null;
  private port = 0;
  private readonly sessions = new Map<string, TorrentSession>();
  private readonly cleanupTimer: NodeJS.Timeout;

  constructor() {
    installWebTorrentPeerHandshakeGuard();
    this.cleanupTimer = setInterval(() => void this.cleanup(), 30_000);
    this.cleanupTimer.unref?.();
  }

  private getClient(): WebTorrent {
    if (!this.client) {
      this.client = new WebTorrent({ dht: true, tracker: true, webSeeds: true });
      this.client.on('error', (error: Error) => {
        this.logger.warn(`Cliente torrent: ${error.message}`);
      });
    }
    return this.client;
  }

  private async ensureServer(): Promise<number> {
    if (this.server && this.port > 0) return this.port;
    const server = createServer((req, res) => this.handleRequest(req, res));
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', () => {
        server.off('error', reject);
        resolve();
      });
    });
    this.server = server;
    const address = server.address();
    this.port = typeof address === 'object' && address ? address.port : 0;
    return this.port;
  }

  private buildMagnet(infoHash: string, trackers: string[] | undefined): string {
    const allowed = new Set<string>();
    for (const tracker of [...(trackers ?? []), ...DEFAULT_TRACKERS]) {
      const value = tracker.trim();
      if (!/^(udp|https?|wss?):\/\//i.test(value)) continue;
      allowed.add(value.slice(0, 500));
      if (allowed.size >= 25) break;
    }
    const trackerParams = [...allowed].map((tracker) => `&tr=${encodeURIComponent(tracker)}`).join('');
    return `magnet:?xt=urn:btih:${infoHash.toLowerCase()}${trackerParams}`;
  }

  private pickFile(torrent: Torrent, fileIdx?: number): TorrentFile | null {
    const files = torrent.files ?? [];
    if (typeof fileIdx === 'number' && Number.isInteger(fileIdx) && fileIdx >= 0) {
      const candidate = files[fileIdx];
      if (candidate && candidate.length > 0) return candidate;
    }
    const videos = files.filter((file) => VIDEO_EXTENSION.test(file.name) && file.length > 0);
    const pool = videos.length > 0 ? videos : files.filter((file) => file.length > 0);
    return [...pool].sort((first, second) => second.length - first.length)[0] ?? null;
  }

  private async destroySession(id: string): Promise<void> {
    const session = this.sessions.get(id);
    if (!session) return;
    this.sessions.delete(id);
    const torrent = session.torrent;
    try {
      // Cierra primero los peers para que no sigan enviando peticiones mientras se libera el store.
      const wires = (torrent as unknown as { wires?: Array<{ destroy?: () => void }> }).wires ?? [];
      for (const wire of wires) {
        try {
          wire.destroy?.();
        } catch {
          // Wire ya cerrado.
        }
      }
      await this.client?.remove(torrent, { destroyStore: true });
    } catch {
      // El torrent ya se había eliminado o el cliente estaba cerrado.
    }
    try {
      // WebTorrent pone store=null al destruir, pero una petición tardía de un peer puede
      // seguir llamando a torrent.store.get(). Dejamos un store inerte para evitar el crash.
      const target = torrent as unknown as { store?: unknown };
      if (!target.store) {
        target.store = {
          get: (_index: number, _opts: unknown, callback?: (error: Error) => void) => {
            if (typeof callback === 'function') callback(new Error('Torrent destroyed'));
          },
        };
      }
    } catch {
      // Si no se puede proteger el store, continuamos con la limpieza.
    }
    await rm(session.dir, { recursive: true, force: true }).catch(() => undefined);
  }

  private async cleanup(): Promise<void> {
    const now = Date.now();
    for (const [id, session] of this.sessions) {
      if (
        now - session.createdAt > SESSION_MAX_AGE_MS ||
        (session.activeRequests === 0 && now - session.lastAccess > SESSION_IDLE_MS)
      ) {
        await this.destroySession(id);
      }
    }
    if (this.sessions.size > MAX_SESSIONS) {
      const oldest = [...this.sessions.values()]
        .filter((session) => session.activeRequests === 0)
        .sort((first, second) => first.lastAccess - second.lastAccess)
        .slice(0, this.sessions.size - MAX_SESSIONS);
      for (const session of oldest) await this.destroySession(session.id);
    }
  }

  private parseProbe(stderr: string): {
    durationSeconds: number | null;
    audioTracks: string[];
    subtitleTracks: SubtitleTrackInfo[];
  } {
    const durationMatch = /Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(stderr);
    const durationSeconds = durationMatch
      ? Number(durationMatch[1]) * 3600 + Number(durationMatch[2]) * 60 + Number(durationMatch[3])
      : null;
    const audioTracks: string[] = [];
    const subtitleTracks: SubtitleTrackInfo[] = [];
    const streamRegex =
      /Stream #0:\d+(?:\[[^\]]+\])?(?:\(([^)]*)\))?:\s*(Video|Audio|Subtitle):\s*([A-Za-z0-9_]+)/g;
    let match: RegExpExecArray | null;
    let subtitleIndex = 0;
    while ((match = streamRegex.exec(stderr)) !== null) {
      const lang = match[1]?.trim() ?? null;
      const kind = match[2];
      const codec = match[3]?.toLowerCase() ?? '';
      if (kind === 'Audio') {
        const index = audioTracks.length;
        audioTracks.push(languageLabel(lang, 'audio', index));
      } else if (kind === 'Subtitle') {
        const currentSubtitleIndex = subtitleIndex;
        subtitleIndex += 1;
        if (SUBTITLE_BITMAP_CODECS.has(codec)) continue;
        const index = subtitleTracks.length;
        const label = languageLabel(lang, 'subtitle', index);
        subtitleTracks.push({
          index: currentSubtitleIndex,
          lang: lang?.toLowerCase() || `s${index + 1}`,
          label,
        });
      }
    }
    const dedupeLabels = (labels: string[]): string[] => {
      const totals = new Map<string, number>();
      for (const label of labels) totals.set(label, (totals.get(label) ?? 0) + 1);
      const seen = new Map<string, number>();
      return labels.map((label) => {
        if ((totals.get(label) ?? 0) <= 1) return label;
        const next = (seen.get(label) ?? 0) + 1;
        seen.set(label, next);
        return `${label} ${next}`;
      });
    };
    const subtitleLabels = dedupeLabels(subtitleTracks.map((track) => track.label));
    return {
      durationSeconds: durationSeconds !== null && Number.isFinite(durationSeconds) && durationSeconds > 0 ? durationSeconds : null,
      audioTracks: dedupeLabels(audioTracks),
      subtitleTracks: subtitleTracks.map((track, index) => ({
        ...track,
        label: subtitleLabels[index] ?? track.label,
      })),
    };
  }

  private async probe(url: string): Promise<{
    durationSeconds: number | null;
    audioTracks: string[];
    subtitleTracks: SubtitleTrackInfo[];
  }> {
    const binary = process.env.FFMPEG_PATH?.trim() || (typeof ffmpegStatic === 'string' ? ffmpegStatic : 'ffmpeg');
    return new Promise((resolve) => {
      let stderr = '';
      let finished = false;
      const finish = (): void => {
        if (finished) return;
        finished = true;
        resolve(this.parseProbe(stderr));
      };
      let child: ReturnType<typeof spawn>;
      try {
        child = spawn(
          binary,
          [
            '-hide_banner',
            '-loglevel',
            'info',
            '-rw_timeout',
            '20000000',
            '-analyzeduration',
            '1000000',
            '-probesize',
            '1000000',
            '-i',
            url,
          ],
          {
            stdio: ['ignore', 'ignore', 'pipe'],
            windowsHide: true,
          },
        );
      } catch {
        resolve({ durationSeconds: null, audioTracks: [], subtitleTracks: [] });
        return;
      }
      const timer = setTimeout(() => {
        try {
          child.kill('SIGKILL');
        } catch {
          // Proceso ya terminado.
        }
        finish();
      }, PROBE_TIMEOUT_MS);
      child.stderr?.on('data', (chunk: Buffer) => {
        stderr += chunk.toString('utf8');
        if (stderr.length > 128 * 1024) stderr = stderr.slice(-128 * 1024);
      });
      child.once('error', () => {
        clearTimeout(timer);
        finish();
      });
      child.once('close', () => {
        clearTimeout(timer);
        finish();
      });
    });
  }

  private infoOf(session: TorrentSession): TorrentStreamInfo {
    return {
      id: session.id,
      url: session.url,
      durationSeconds: session.durationSeconds,
      audioTracks: session.audioTracks,
      subtitleTracks: session.subtitleTracks,
      metadataPending: !session.probeSucceeded && (session.probePromise !== null || session.probeAttempts < 2),
    };
  }

  private startProbe(session: TorrentSession): void {
    if (session.probePromise || session.probeSucceeded || session.probeAttempts >= 2) return;
    if (session.probeAttempts > 0 && Date.now() - session.lastProbeEndedAt < 3000) return;
    session.probeAttempts += 1;
    let promise: Promise<void>;
    promise = this.probe(session.url)
      .then((probed) => {
        if (!this.sessions.has(session.id)) return;
        session.durationSeconds = probed.durationSeconds;
        session.audioTracks = probed.audioTracks;
        session.subtitleTracks = probed.subtitleTracks;
        session.probeSucceeded =
          probed.durationSeconds !== null || probed.audioTracks.length > 0 || probed.subtitleTracks.length > 0;
      })
      .catch(() => undefined)
      .finally(() => {
        session.lastProbeEndedAt = Date.now();
        if (session.probePromise === promise) session.probePromise = null;
      });
    session.probePromise = promise;
  }

  async getStreamInfo(input: TorrentStreamInput): Promise<TorrentStreamInfo | null> {
    const infoHash = input.infoHash.trim().toLowerCase();
    if (!/^[a-f0-9]{40}$/.test(infoHash)) return null;
    const requestedFileIdx =
      typeof input.fileIdx === 'number' && Number.isInteger(input.fileIdx) && input.fileIdx >= 0 ? input.fileIdx : null;
    for (const existing of this.sessions.values()) {
      if (existing.infoHash !== infoHash) continue;
      if (existing.requestedFileIdx !== null && requestedFileIdx !== null && existing.requestedFileIdx !== requestedFileIdx) {
        continue;
      }
      existing.lastAccess = Date.now();
      this.startProbe(existing);
      return this.infoOf(existing);
    }
    return null;
  }

  private findSession(input: TorrentStreamInput): TorrentSession | null {
    const infoHash = input.infoHash.trim().toLowerCase();
    if (!/^[a-f0-9]{40}$/.test(infoHash)) return null;
    const requestedFileIdx =
      typeof input.fileIdx === 'number' && Number.isInteger(input.fileIdx) && input.fileIdx >= 0 ? input.fileIdx : null;
    for (const existing of this.sessions.values()) {
      if (existing.infoHash !== infoHash) continue;
      if (existing.requestedFileIdx !== null && requestedFileIdx !== null && existing.requestedFileIdx !== requestedFileIdx) {
        continue;
      }
      return existing;
    }
    return null;
  }

  private runSubtitleExtraction(
    session: TorrentSession,
    track: number,
    start: number,
    duration: number,
  ): Promise<SubtitleCue[]> {
    const binary = process.env.FFMPEG_PATH?.trim() || (typeof ffmpegStatic === 'string' ? ffmpegStatic : 'ffmpeg');
    return new Promise((resolve) => {
      let stdout = '';
      let finished = false;
      const finish = (): void => {
        if (finished) return;
        finished = true;
        resolve(parseWebVttCues(stdout, start));
      };
      let child: ReturnType<typeof spawn>;
      try {
        child = spawn(
          binary,
          [
            '-hide_banner',
            '-loglevel',
            'error',
            '-nostdin',
            '-rw_timeout',
            '20000000',
            '-ss',
            String(start),
            '-i',
            session.url,
            '-map',
            `0:s:${track}?`,
            '-t',
            String(duration),
            '-f',
            'webvtt',
            'pipe:1',
          ],
          { stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true },
        );
      } catch {
        resolve([]);
        return;
      }
      const timer = setTimeout(() => {
        try {
          child.kill('SIGKILL');
        } catch {
          // Proceso ya terminado.
        }
        finish();
      }, 25_000);
      child.stdout?.on('data', (chunk: Buffer) => {
        stdout += chunk.toString('utf8');
        if (stdout.length > 512 * 1024) stdout = stdout.slice(-512 * 1024);
      });
      child.once('error', () => {
        clearTimeout(timer);
        finish();
      });
      child.once('close', () => {
        clearTimeout(timer);
        finish();
      });
    });
  }

  async extractSubtitleCues(
    input: TorrentStreamInput & { track: number; start: number; duration: number },
  ): Promise<SubtitleCue[] | null> {
    const session = this.findSession(input);
    if (!session) return null;
    if (!session.subtitleTracks.some((track) => track.index === input.track)) return [];
    const start = Math.max(0, Math.round(input.start * 1000) / 1000);
    const duration = Math.min(120, Math.max(1, Math.round(input.duration * 1000) / 1000));
    session.lastAccess = Date.now();
    const cacheKey = `${input.track}:${start.toFixed(1)}:${duration.toFixed(1)}`;
    const existing = session.subtitleCache.get(cacheKey);
    if (existing) return existing;
    const promise = this.runSubtitleExtraction(session, input.track, start, duration);
    session.subtitleCache.set(cacheKey, promise);
    if (session.subtitleCache.size > 24) {
      const oldest = session.subtitleCache.keys().next().value as string | undefined;
      if (oldest && oldest !== cacheKey) session.subtitleCache.delete(oldest);
    }
    return promise;
  }

  async createStream(input: TorrentStreamInput): Promise<TorrentStreamInfo> {
    const infoHash = input.infoHash.trim().toLowerCase();
    if (!/^[a-f0-9]{40}$/.test(infoHash)) {
      throw new AppException('UNSUPPORTED_STREAM', 409, 'El identificador del torrent no es válido');
    }
    const requestedFileIdx =
      typeof input.fileIdx === 'number' && Number.isInteger(input.fileIdx) && input.fileIdx >= 0 ? input.fileIdx : null;
    for (const existing of this.sessions.values()) {
      if (existing.infoHash !== infoHash) continue;
      if (existing.requestedFileIdx !== null && requestedFileIdx !== null && existing.requestedFileIdx !== requestedFileIdx) {
        continue;
      }
      existing.lastAccess = Date.now();
      this.startProbe(existing);
      return this.infoOf(existing);
    }
    const port = await this.ensureServer();
    const client = this.getClient();
    const id = randomUUID();
    const dir = join(tmpdir(), 'josetev-torrents', id);
    await mkdir(dir, { recursive: true });
    const torrent = client.add(this.buildMagnet(infoHash, input.trackers), {
      path: dir,
      deselect: true,
    });
    torrent.on('warning', () => undefined);
    torrent.on('error', (error: Error) => {
      this.logger.warn(`Torrent ${infoHash}: ${error.message}`);
    });
    try {
      await new Promise<void>((resolve, reject) => {
        if (torrent.ready) {
          resolve();
          return;
        }
        const timer = setTimeout(() => {
          cleanup();
          reject(new AppException('ADDON_TORRENT_TIMEOUT', 504, 'No se pudo obtener la información del torrent a tiempo'));
        }, METADATA_TIMEOUT_MS);
        const onReady = (): void => {
          cleanup();
          resolve();
        };
        const onError = (error: Error): void => {
          cleanup();
          reject(new AppException('ADDON_TORRENT_ERROR', 502, `No se pudo cargar el torrent: ${error.message}`));
        };
        const cleanup = (): void => {
          clearTimeout(timer);
          torrent.removeListener('ready', onReady);
          torrent.removeListener('error', onError);
        };
        torrent.once('ready', onReady);
        torrent.once('error', onError);
      });
    } catch (error) {
      await this.client?.remove(torrent, { destroyStore: true }).catch(() => undefined);
      await rm(dir, { recursive: true, force: true }).catch(() => undefined);
      throw error;
    }

    const file = this.pickFile(torrent, requestedFileIdx ?? undefined);
    if (!file) {
      await this.client?.remove(torrent, { destroyStore: true }).catch(() => undefined);
      await rm(dir, { recursive: true, force: true }).catch(() => undefined);
      throw new AppException('ADDON_TORRENT_ERROR', 502, 'El torrent no contiene ningún archivo reproducible');
    }

    const now = Date.now();
    const url = `http://127.0.0.1:${port}/torrent/${id}`;
    const session: TorrentSession = {
      id,
      infoHash,
      requestedFileIdx,
      torrent,
      file,
      dir,
      url,
      createdAt: now,
      lastAccess: now,
      activeRequests: 0,
      durationSeconds: null,
      audioTracks: [],
      subtitleTracks: [],
      subtitleCache: new Map(),
      probeSucceeded: false,
      probeAttempts: 0,
      probePromise: null,
      lastProbeEndedAt: 0,
    };
    this.sessions.set(id, session);
    // La sonda con FFmpeg se lanza bajo demanda (web/metadata). Los clientes nativos
    // pueden reproducir el archivo directo sin encender FFmpeg en el servidor.
    await this.cleanup();
    return this.infoOf(session);
  }

  private handleRequest(req: IncomingMessage, res: ServerResponse): void {
    try {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.writeHead(405);
        res.end();
        return;
      }
      const url = new URL(req.url ?? '/', 'http://127.0.0.1');
      const match = /^\/torrent\/([^/]+)$/.exec(url.pathname);
      const session = match ? this.sessions.get(match[1] as string) : undefined;
      if (!session) {
        res.writeHead(404);
        res.end();
        return;
      }
      const file = session.file;
      const total = file.length;
      let start = 0;
      let end = total - 1;
      const rangeHeader = req.headers.range;
      if (rangeHeader) {
        const rangeMatch = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());
        if (!rangeMatch) {
          res.writeHead(416, { 'content-range': `bytes */${total}` });
          res.end();
          return;
        }
        if (rangeMatch[1] === '' && rangeMatch[2] !== '') {
          const suffix = Number(rangeMatch[2]);
          start = Math.max(0, total - suffix);
        } else {
          start = Number(rangeMatch[1] || 0);
          if (rangeMatch[2] !== '') end = Math.min(total - 1, Number(rangeMatch[2]));
        }
        if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end < start || start >= total) {
          res.writeHead(416, { 'content-range': `bytes */${total}` });
          res.end();
          return;
        }
      }
      res.writeHead(rangeHeader ? 206 : 200, {
        'content-type': file.type || 'application/octet-stream',
        'accept-ranges': 'bytes',
        'content-length': String(end - start + 1),
        ...(rangeHeader ? { 'content-range': `bytes ${start}-${end}/${total}` } : {}),
      });
      if (req.method === 'HEAD') {
        res.end();
        return;
      }
      session.activeRequests += 1;
      session.lastAccess = Date.now();
      const stream = file.createReadStream({ start, end });
      let finished = false;
      const finish = (): void => {
        if (finished) return;
        finished = true;
        session.activeRequests = Math.max(0, session.activeRequests - 1);
        session.lastAccess = Date.now();
      };
      res.on('close', () => {
        finish();
        try {
          stream.destroy();
        } catch {
          // Stream ya cerrado.
        }
      });
      stream.on('error', () => {
        finish();
        if (!res.headersSent) res.writeHead(502);
        res.destroy();
      });
      stream.pipe(res);
    } catch {
      if (!res.headersSent) res.writeHead(500);
      res.end();
    }
  }

  async onModuleDestroy(): Promise<void> {
    clearInterval(this.cleanupTimer);
    await Promise.all([...this.sessions.keys()].map((id) => this.destroySession(id)));
    this.server?.close();
    this.server = null;
    if (this.client) {
      await new Promise<void>((resolve) => {
        try {
          this.client?.destroy(() => resolve());
        } catch {
          resolve();
        }
      });
      this.client = null;
    }
  }
}
