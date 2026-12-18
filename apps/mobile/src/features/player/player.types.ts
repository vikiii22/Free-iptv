export interface LivePlayerProps {
  src: string;
  title?: string;
  live?: boolean;
  onPlaying?: () => void;
  onError?: (message: string) => void;
}
