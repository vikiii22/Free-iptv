export interface VodSubtitleOption {
  lang: string;
  label: string;
}

export interface PlayerVodProps {
  src: string;
  format: 'hls' | 'file';
  title?: string;
  startPosition?: number;
  subtitles?: VodSubtitleOption[];
  audioTracks?: string[];
  onPlaying?: () => void;
  onProgress?: (positionSeconds: number, durationSeconds: number) => void;
  onEnded?: (positionSeconds: number, durationSeconds: number) => void;
  onError?: (message: string) => void;
}
