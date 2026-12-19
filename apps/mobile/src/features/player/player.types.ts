export interface LivePlayerProps {
  src: string;
  fallbackSrc?: string;
  transport?: 'hls' | 'mpegts';
  title?: string;
  live?: boolean;
  onPlaying?: () => void;
  onError?: (message: string) => void;
}
