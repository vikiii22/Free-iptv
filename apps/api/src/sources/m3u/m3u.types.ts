export type M3uKind = 'live' | 'movie' | 'series';

export interface CatchupInfo {
  supported: boolean;
  type: string | null;
  days: number;
  sourceTemplate: string | null;
  timezone: string;
  correctionHours: number;
}

export interface VodClassification {
  title: string;
  year: number | null;
  season: number | null;
  episode: number | null;
  episodeTitle: string | null;
}

export interface M3uEntry {
  name: string;
  url: string;
  line: number;
  headers: Record<string, string>;
  catchup: CatchupInfo;
  kind: M3uKind;
  rawGroup: string;
  tvgId: string | null;
  tvgName: string | null;
  tvgLogo: string | null;
  tvgChno: number | null;
  language: string | null;
  rating: number | null;
  vod: VodClassification | null;
}

export interface ClassificationPatterns {
  seriesPatterns?: string[];
  seriesGroups?: string[];
  vodGroups?: string[];
  vodExtensions?: string[];
}

export interface ParseM3uOptions {
  classify?: boolean;
  patterns?: ClassificationPatterns;
}

export interface ParseM3uResult {
  header: Record<string, string>;
  entries: M3uEntry[];
  errors: string[];
}
