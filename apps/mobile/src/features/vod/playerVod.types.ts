export interface VodSubtitleOption {
  index?: number;
  lang: string;
  label: string;
}

export interface VodSubtitleCue {
  start: number;
  end: number;
  text: string;
}

export interface VodReloadSourceOptions {
  startSeconds: number;
  audioTrack?: number | null;
}

export interface PlayerVodProps {
  src: string;
  format: 'hls' | 'file' | 'transcode';
  title?: string;
  startPosition?: number;
  durationSeconds?: number | null;
  subtitles?: VodSubtitleOption[];
  audioTracks?: string[];
  /** Pista de audio seleccionada (modo transcode). */
  audioTrack?: number | null;
  /** Pista de subtítulos seleccionada (modo transcode; null = desactivados). */
  subtitleTrack?: number | null;
  /** Reinicia el transcode en otro segundo o con otra pista de audio. */
  onReloadSource?: (options: VodReloadSourceOptions) => Promise<void> | void;
  /** Selecciona la pista de subtítulos en modo transcode (sin reiniciar el vídeo). */
  onSelectSubtitleTrack?: (track: number | null) => void;
  /** Carga los subtítulos extraídos para una ventana de tiempo del torrent. */
  loadSubtitles?: (track: number, startSeconds: number, durationSeconds: number) => Promise<VodSubtitleCue[]>;
  /** Pantalla completa controlada por la pantalla (TV). */
  fullscreen?: boolean;
  onToggleFullscreen?: () => void;
  onPlaying?: () => void;
  onProgress?: (positionSeconds: number, durationSeconds: number) => void;
  onEnded?: (positionSeconds: number, durationSeconds: number) => void;
  onError?: (message: string) => void;
}
