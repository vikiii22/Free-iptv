export interface LivePlayerProps {
  src: string;
  fallbackSrc?: string;
  title?: string;
  live?: boolean;
  onPlaying?: () => void;
  onError?: (message: string) => void;
}
