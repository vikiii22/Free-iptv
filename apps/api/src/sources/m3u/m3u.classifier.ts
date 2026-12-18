import type { ClassificationPatterns, M3uKind, VodClassification } from './m3u.types.js';

export interface ClassificationResult {
  kind: M3uKind;
  vod: VodClassification | null;
}

export interface DefaultClassificationPatterns {
  seriesPatterns: string[];
  seriesGroups: string[];
  vodGroups: string[];
  vodExtensions: string[];
}

export const DEFAULT_CLASSIFICATION_PATTERNS: DefaultClassificationPatterns = {
  seriesPatterns: [
    's\\d{1,2}\\s*[._ -]?\\s*e\\d{1,3}',
    'temporada\\s+\\d+',
    'season\\s+\\d+',
    'cap[ií]tulo\\s+\\d+',
    'episodio\\s+\\d+',
  ],
  seriesGroups: ['serie', 'series', 'temporada', 'temporadas'],
  vodGroups: [
    'vod',
    'pelicula',
    'peliculas',
    'movie',
    'movies',
    'cine',
    'estreno',
    'estrenos',
  ],
  vodExtensions: ['.mp4', '.mkv', '.avi', '.mov', '.webm', '.m4v'],
};

export function normalizeName(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function slugify(value: string): string {
  return normalizeName(value).replace(/\s+/g, '-') || 'item';
}

export function channelDedupeKey(input: { tvgId?: string | null; name: string }): string {
  // Algunos proveedores reutilizan el mismo tvg-id en canales distintos (SD/HD/FHD,
  // variantes A/B...). Incluir el nombre evita colapsarlos en un único canal.
  const tvgId = input.tvgId?.trim().toLowerCase();
  const name = normalizeName(input.name);
  if (tvgId) return `tvg:${tvgId}|name:${name}`;
  return `name:${name}`;
}

export function vodDedupeKey(kind: 'movie' | 'series', title: string, year: number | null): string {
  return `${kind}:${slugify(title)}:${year ?? 'na'}`;
}

function groupMatches(terms: string[], groupTitle: string | null | undefined): boolean {
  const groupTokens = normalizeName(groupTitle ?? '').split(' ').filter(Boolean);
  if (groupTokens.length === 0) return false;
  return terms.some((term) => {
    const termTokens = normalizeName(term).split(' ').filter(Boolean);
    return termTokens.length > 0 && termTokens.every((token) => groupTokens.includes(token));
  });
}

function pathnameOf(url: string): string {
  try {
    return new URL(url).pathname.toLowerCase();
  } catch {
    return url.toLowerCase().split('?')[0] ?? '';
  }
}

function urlExtension(url: string): string {
  const pathname = pathnameOf(url);
  const dot = pathname.lastIndexOf('.');
  return dot >= 0 ? pathname.slice(dot) : '';
}

function collapse(value: string): string {
  return value.replace(/\s+/g, ' ').replace(/^[\s\-–—:._]+|[\s\-–—:._]+$/g, '').trim();
}

function stripExtension(title: string): string {
  return title.replace(/\.(mp4|mkv|avi|mov|webm|m4v|m3u8|ts)(\?.*)?$/i, '');
}

function removeYear(title: string): { title: string; year: number | null } {
  const parenthesized = /\(\s*((?:19|20)\d{2})\s*\)|\[\s*((?:19|20)\d{2})\s*\]/.exec(title);
  if (parenthesized) {
    const year = Number(parenthesized[1] ?? parenthesized[2]);
    return { year, title: collapse(title.replace(parenthesized[0], ' ')) };
  }
  const trailing = /(?:^|[\s._-])((?:19|20)\d{2})\s*$/.exec(title);
  if (trailing?.[1]) {
    const year = Number(trailing[1]);
    return { year, title: collapse(title.slice(0, trailing.index)) };
  }
  return { title, year: null };
}

function cleanSeriesTitle(title: string): string {
  return collapse(
    title
      .replace(/\bS\d{1,2}\s*[._ -]?\s*E\d{1,3}\b/gi, ' ')
      .replace(/(?:^|[^a-z0-9])(\d{1,2})x(\d{1,3})(?:[^a-z0-9]|$)/gi, ' ')
      .replace(/\b(?:temporada|season)\s+\d{1,2}\b/gi, ' ')
      .replace(/\b(?:cap[ií]tulo|episodio|episode|ep)\s*[.\-_: ]*\d{1,3}\b/gi, ' '),
  );
}

export function classifyEntry(
  rawTitle: string,
  groupTitle: string | null | undefined,
  url: string,
  patterns: ClassificationPatterns = {},
): ClassificationResult {
  const merged: DefaultClassificationPatterns = {
    seriesPatterns: patterns.seriesPatterns ?? DEFAULT_CLASSIFICATION_PATTERNS.seriesPatterns,
    seriesGroups: patterns.seriesGroups ?? DEFAULT_CLASSIFICATION_PATTERNS.seriesGroups,
    vodGroups: patterns.vodGroups ?? DEFAULT_CLASSIFICATION_PATTERNS.vodGroups,
    vodExtensions: patterns.vodExtensions ?? DEFAULT_CLASSIFICATION_PATTERNS.vodExtensions,
  };

  const baseTitle = collapse(stripExtension(rawTitle.trim()).replaceAll('_', ' '));
  const extension = urlExtension(url);
  const isHls = extension === '.m3u8' || extension === '.m3u';
  const customSeriesPattern = merged.seriesPatterns
    .map((pattern) => {
      try {
        return new RegExp(pattern, 'i');
      } catch {
        return null;
      }
    })
    .filter((regex): regex is RegExp => regex !== null && regex.source !== '');
  // El patrón por defecto SxxExx se reconoce igualmente con los regex dedicados de abajo.
  const episodeSxe = /\bS(\d{1,2})\s*[._ -]?\s*E(\d{1,3})\b/i.exec(baseTitle);
  const episodeX = /(?:^|[^a-z0-9])(\d{1,2})x(\d{1,3})(?:[^a-z0-9]|$)/i.exec(baseTitle);
  const seasonMatch = /\b(?:temporada|season)\s+(\d{1,2})\b/i.exec(baseTitle);
  const episodeMatch = /\b(?:cap[ií]tulo|episodio|episode|ep)\s*[.\-_: ]*(\d{1,3})\b/i.exec(baseTitle);
  const customMatch =
    !episodeSxe && !episodeX && !(seasonMatch && episodeMatch)
      ? customSeriesPattern.find((regex) => regex.test(baseTitle))
      : undefined;

  const isSeriesByPattern = Boolean(episodeSxe || episodeX || (seasonMatch && episodeMatch) || customMatch);
  const isSeriesGroup = groupMatches(merged.seriesGroups, groupTitle);

  if (isSeriesByPattern || (isSeriesGroup && !isHls)) {
    const season = episodeSxe
      ? Number(episodeSxe[1])
      : episodeX
        ? Number(episodeX[1])
        : seasonMatch
          ? Number(seasonMatch[1])
          : null;
    const episode = episodeSxe
      ? Number(episodeSxe[2])
      : episodeX
        ? Number(episodeX[2])
        : episodeMatch
          ? Number(episodeMatch[1])
          : null;

    let start = -1;
    let end = -1;
    if (episodeSxe && episodeSxe.index !== undefined) {
      start = episodeSxe.index;
      end = start + episodeSxe[0].length;
    } else if (episodeX && episodeX.index !== undefined) {
      start = episodeX.index;
      end = start + episodeX[0].length;
    } else if (seasonMatch && episodeMatch) {
      const seasonIndex = seasonMatch.index ?? 0;
      const episodeIndex = episodeMatch.index ?? 0;
      start = Math.min(seasonIndex, episodeIndex);
      end = Math.max(seasonIndex + seasonMatch[0].length, episodeIndex + episodeMatch[0].length);
    } else if (customMatch) {
      const match = customMatch.exec(baseTitle);
      if (match && match.index !== undefined) {
        start = match.index;
        end = start + match[0].length;
      }
    }

    let seriesTitle = baseTitle;
    let episodeTitle: string | null = null;
    if (start >= 0 && end > start) {
      const prefix = collapse(baseTitle.slice(0, start));
      const suffix = collapse(baseTitle.slice(end).replace(/^[\s\-–—:._)]+/, ''));
      seriesTitle = prefix || collapse(groupTitle ?? '') || baseTitle;
      episodeTitle = prefix && suffix ? suffix : null;
    }
    const withYear = removeYear(seriesTitle);
    return {
      kind: 'series',
      vod: {
        title: withYear.title,
        year: withYear.year,
        season,
        episode,
        episodeTitle,
      },
    };
  }

  if (isHls) return { kind: 'live', vod: null };

  const isVodExtension = merged.vodExtensions.includes(extension);
  const isVodGroup = groupMatches(merged.vodGroups, groupTitle);
  const yearInfo = removeYear(baseTitle);
  const isMovie = isVodGroup || isVodExtension || yearInfo.year !== null;
  if (isMovie) {
    return {
      kind: 'movie',
      vod: {
        title: yearInfo.title,
        year: yearInfo.year,
        season: null,
        episode: null,
        episodeTitle: null,
      },
    };
  }
  return { kind: 'live', vod: null };
}
