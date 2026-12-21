export interface LivePlayerProps {
  src: string;
  fallbackSrc?: string;
  transport?: 'hls' | 'mpegts';
  title?: string;
  live?: boolean;
  startMuted?: boolean;
  bufferSeconds?: number;
  onBufferSecondsChange?: (seconds: number) => void;
  onPlaying?: () => void;
  onError?: (message: string) => void;
}
