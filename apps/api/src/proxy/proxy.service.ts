import { Readable } from 'node:stream';
import { Inject, Injectable } from '@nestjs/common';
import { AppException } from '../common/app-exception.js';
import { ENV } from '../config/config.module.js';
import type { EnvConfig } from '../config/env.js';
import { rewriteHlsManifest } from './hls-rewrite.js';
import { ProxyTokenService, type ProxyTokenPayload } from './proxy-token.service.js';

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
const UPSTREAM_HEADERS_TIMEOUT_MS = 15_000;

@Injectable()
export class ProxyService {
  constructor(
    private readonly tokens: ProxyTokenService,
    @Inject(ENV) private readonly env: EnvConfig,
  ) {}

  private buildChildProxyUrl(payload: ProxyTokenPayload, absoluteUrl: string): string {
    const { token } = this.tokens.createToken({
      url: absoluteUrl,
      headers: payload.h,
      userId: payload.uid,
      sessionId: payload.sid,
      channelId: payload.ch ?? null,
      ttlSeconds: this.env.streamChildTokenTtlSeconds,
    });
    return `${this.env.publicApiUrl}/proxy/stream?t=${encodeURIComponent(token)}`;
  }

  async handle(token: string, rangeHeader?: string): Promise<ProxyResult> {
    const payload = this.tokens.verifyToken(token);
    const headers: Record<string, string> = { ...(payload.h ?? {}) };
    if (!Object.keys(headers).some((key) => key.toLowerCase() === 'user-agent')) {
      headers['user-agent'] = 'JoseteV/0.1 (+HLS proxy)';
    }
    if (rangeHeader) headers.range = rangeHeader;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), UPSTREAM_HEADERS_TIMEOUT_MS);
    let response: Response;
    try {
      response = await fetch(payload.u, {
        method: 'GET',
        headers,
        redirect: 'follow',
        signal: controller.signal,
      });
    } catch {
      throw new AppException('UPSTREAM_ERROR', 502, 'No se pudo contactar con el servidor de origen');
    } finally {
      clearTimeout(timer);
    }

    if (!response.ok) {
      void response.body?.cancel().catch(() => undefined);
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
      const text = await response.text();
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
    const stream = Readable.fromWeb(response.body as never);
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
