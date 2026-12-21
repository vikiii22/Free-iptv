export type NativeLiveStage = 'direct' | 'hls' | 'progressive' | 'transcode';
export type VlcLiveStage = 'direct' | 'hls';
export type NativeVideoContentType = 'hls' | 'progressive';

export interface NativeLiveTicketUrls {
  proxyUrl: string;
  directProxyUrl?: string;
  transcodeProxyUrl?: string;
}

/** Si el reproductor nativo no sale de idle/loading en este tiempo, se trata como fallo. */
export const NATIVE_LIVE_LOAD_TIMEOUT_MS = 10_000;

export function isNativeLoadingStatus(status: string): boolean {
  return status === 'idle' || status === 'loading';
}

export interface NativeVideoSource {
  uri: string;
  contentType: NativeVideoContentType;
}

export interface NativeLivePlaybackSource {
  src: string;
  contentType: NativeVideoContentType;
}

export function buildNativeVideoSource(
  uri: string,
  contentType: NativeVideoContentType,
): NativeVideoSource {
  return { uri, contentType };
}

export function initialNativeLiveStage(
  ticket: Pick<NativeLiveTicketUrls, 'proxyUrl' | 'directProxyUrl'>,
): NativeLiveStage {
  return ticket.directProxyUrl ? 'direct' : 'hls';
}

/**
 * El proxy no termina en `.m3u8`, así que expo-video necesita el contentType explícito.
 * Los canales Xtream prefieren el TS continuo directo; si falla se prueba HLS, luego el
 * mismo proxy como TS progresivo y solo al final FFmpeg si está habilitado.
 */
export function nextNativeLiveStage(
  stage: NativeLiveStage,
  canTranscode: boolean,
): NativeLiveStage | null {
  if (stage === 'direct') return 'hls';
  if (stage === 'hls') return 'progressive';
  if (stage === 'progressive' && canTranscode) return 'transcode';
  return null;
}

export function nativeLiveSource(
  stage: NativeLiveStage,
  proxyUrl: string,
  transcodeProxyUrl?: string,
  directProxyUrl?: string,
): NativeLivePlaybackSource {
  if (stage === 'direct' && directProxyUrl) {
    return { src: directProxyUrl, contentType: 'progressive' };
  }
  if (stage === 'transcode' && transcodeProxyUrl) {
    return { src: transcodeProxyUrl, contentType: 'progressive' };
  }
  return {
    src: proxyUrl,
    contentType: stage === 'hls' || stage === 'direct' ? 'hls' : 'progressive',
  };
}

export function initialVlcLiveStage(directSrc?: string): VlcLiveStage {
  return directSrc ? 'direct' : 'hls';
}

export function nextVlcLiveSource(current: VlcLiveStage, hasHls: boolean): VlcLiveStage | null {
  return current === 'direct' && hasHls ? 'hls' : null;
}
