export interface LivePlayerProps {
  src: string;
  fallbackSrc?: string;
  transport?: 'hls' | 'mpegts';
  /** Fuerza el tipo de fuente en expo-video; `auto` mantiene la inferencia por URI. */
  contentType?: 'auto' | 'hls' | 'progressive';
  /** Proxy TS continuo del ticket Xtream para reproducción nativa directa. */
  directSrc?: string;
  title?: string;
  live?: boolean;
  startMuted?: boolean;
  bufferSeconds?: number;
  onBufferSecondsChange?: (seconds: number) => void;
  onPlaying?: () => void;
  onError?: (message: string) => void;
}
