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
  /** Pantalla completa controlada por la pantalla (TV). */
  fullscreen?: boolean;
  onToggleFullscreen?: () => void;
  /** Visibilidad de controles propios VLC (para atajos de mando). */
  onControlsVisibilityChange?: (visible: boolean) => void;
  /** Zapping con ↑/↓ cuando los controles están ocultos en pantalla completa. */
  onTvZap?: (delta: number) => void;
  onPlaying?: () => void;
  onError?: (message: string) => void;
}
