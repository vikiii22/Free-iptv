import { parseAgeRating } from '../../common/age-rating.js';
import { channelDedupeKey, classifyEntry, vodDedupeKey } from './m3u.classifier.js';
import type {
  CatchupInfo,
  M3uEntry,
  ParseM3uOptions,
  ParseM3uResult,
} from './m3u.types.js';

interface PendingEntry {
  attrs: Record<string, string>;
  title: string;
  line: number;
  headers: Record<string, string>;
  extgrp: string | null;
}

const URL_SCHEME = /^[a-z][a-z0-9+.-]*:\/\//i;
const SUPPORTED_SCHEME = /^https?:\/\//i;

export function parseAttributes(input: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const regex = /([A-Za-z0-9_-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s,]+))/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(input)) !== null) {
    const key = match[1]!.toLowerCase();
    const value = match[2] ?? match[3] ?? match[4] ?? '';
    attrs[key] = value.trim();
  }
  return attrs;
}

function splitExtinf(content: string): { duration: string; attrsText: string; title: string } {
  let separator = -1;
  let quote: '"' | "'" | null = null;
  for (let index = 0; index < content.length; index += 1) {
    const char = content[index];
    if (quote) {
      if (char === quote) quote = null;
      continue;
    }
    if (char === '"' || char === "'") {
      quote = char;
      continue;
    }
    if (char === ',') {
      separator = index;
      break;
    }
  }
  const left = separator >= 0 ? content.slice(0, separator) : content;
  const title = separator >= 0 ? content.slice(separator + 1).trim() : '';
  const durationMatch = /^\s*(\S+)\s*(.*)$/.exec(left);
  return {
    duration: durationMatch?.[1] ?? '',
    attrsText: durationMatch?.[2] ?? '',
    title,
  };
}

function parseHeaderLine(line: string): Record<string, string> {
  const rest = line.replace(/^#EXTM3U/i, '').trim();
  return parseAttributes(rest);
}

function parsePipeHeaders(raw: string): Record<string, string> {
  const headers: Record<string, string> = {};
  for (const pair of raw.split('&')) {
    const separator = pair.indexOf('=');
    if (separator <= 0) continue;
    const key = pair.slice(0, separator).trim().toLowerCase();
    const rawValue = pair.slice(separator + 1).trim();
    if (!key) continue;
    try {
      headers[key] = decodeURIComponent(rawValue);
    } catch {
      headers[key] = rawValue;
    }
  }
  return headers;
}

function parseKodiHeaders(value: string): Record<string, string> {
  return parsePipeHeaders(value.replace(/\|/g, '&'));
}

function normalizeVlcHeader(key: string, value: string): Record<string, string> {
  const lower = key.trim().toLowerCase();
  if (lower === 'http-user-agent' || lower === 'user-agent') return { 'user-agent': value.trim() };
  if (lower === 'http-referrer' || lower === 'http-referer' || lower === 'referer' || lower === 'referrer') {
    return { referer: value.trim() };
  }
  if (lower === 'http-origin' || lower === 'origin') return { origin: value.trim() };
  if (lower === 'http-cookie' || lower === 'cookie') return { cookie: value.trim() };
  return lower.startsWith('http-') ? { [lower.slice(5)]: value.trim() } : { [lower]: value.trim() };
}

function parseCatchup(
  attrs: Record<string, string>,
  header: Record<string, string>,
): CatchupInfo {
  const rawType = (attrs.catchup ?? header.catchup ?? '').trim() || null;
  const type = rawType && rawType.toLowerCase() !== 'none' ? rawType : null;
  const sourceTemplate = (attrs['catchup-source'] ?? header['catchup-source'] ?? '').trim() || null;
  const daysRaw = Number.parseInt(attrs['catchup-days'] ?? header['catchup-days'] ?? '7', 10);
  const days = Number.isFinite(daysRaw) && daysRaw >= 0 ? daysRaw : 7;
  const correctionRaw = Number.parseFloat(attrs['catchup-correction'] ?? header['catchup-correction'] ?? '0');
  const correctionHours = Number.isFinite(correctionRaw) ? correctionRaw : 0;
  const timezone = (attrs['catchup-timezone'] ?? header['catchup-timezone'] ?? 'UTC').trim() || 'UTC';
  const normalizedType = type?.toLowerCase() ?? '';
  // En default (o tipos sin plantilla) no hay catch-up si falta catchup-source; append sí puede sin plantilla.
  const hasTemplate = Boolean(sourceTemplate && sourceTemplate.trim().length > 0);
  const supported = Boolean(type && (hasTemplate || normalizedType === 'append'));
  return {
    supported,
    type,
    days,
    sourceTemplate,
    timezone,
    correctionHours,
  };
}

function buildEntry(
  pending: PendingEntry,
  rawUrlLine: string,
  header: Record<string, string>,
  options: ParseM3uOptions,
  errors: string[],
  lineNumber: number,
): M3uEntry | null {
  let url = rawUrlLine.trim();
  let pipeHeaders: Record<string, string> = {};
  const pipeIndex = url.indexOf('|');
  if (pipeIndex >= 0) {
    pipeHeaders = parsePipeHeaders(url.slice(pipeIndex + 1));
    url = url.slice(0, pipeIndex).trim();
  }
  if (!url) {
    errors.push(`Línea ${lineNumber}: URL vacía`);
    return null;
  }
  if (!URL_SCHEME.test(url)) {
    errors.push(`Línea ${lineNumber}: URL con formato inválido`);
    return null;
  }
  if (!SUPPORTED_SCHEME.test(url)) {
    errors.push(`Línea ${lineNumber}: URL no soportada (solo http/https): ${pending.title || url}`);
    return null;
  }

  const attrs = pending.attrs;
  const groupTitle = (attrs['group-title'] ?? pending.extgrp ?? '').trim();
  const tvgName = attrs['tvg-name']?.trim() || null;
  const name = pending.title.trim() || tvgName || `Canal ${lineNumber}`;
  const chnoRaw = attrs['tvg-chno'];
  const chno = chnoRaw && /^\d+$/.test(chnoRaw) ? Number.parseInt(chnoRaw, 10) : null;
  const headers: Record<string, string> = {
    ...pending.headers,
    ...pipeHeaders,
  };

  const classified =
    options.classify === false
      ? { kind: 'live' as const, vod: null }
      : classifyEntry(name, groupTitle, url, options.patterns);

  return {
    name,
    url,
    line: pending.line,
    headers,
    catchup: parseCatchup(attrs, header),
    kind: classified.kind,
    rawGroup: groupTitle,
    tvgId: attrs['tvg-id']?.trim() || null,
    tvgName,
    tvgLogo: attrs['tvg-logo']?.trim() || null,
    tvgChno: chno,
    language: attrs['tvg-language']?.trim() || null,
    rating: parseAgeRating(
      attrs['tvg-rating'] ??
        attrs['age-rating'] ??
        attrs['parental-rating'] ??
        attrs['rating'] ??
        header['tvg-rating'] ??
        header['age-rating'] ??
        null,
    ),
    vod: classified.vod,
  };
}

export function parseM3u(content: string, options: ParseM3uOptions = {}): ParseM3uResult {
  const result: ParseM3uResult = { header: {}, entries: [], errors: [] };
  if (!content) return result;

  const normalized = content.replace(/^\uFEFF/, '');
  const lines = normalized.split(/\r?\n/);
  let headerSeen = false;
  let pending: PendingEntry | null = null;

  for (let index = 0; index < lines.length; index += 1) {
    const lineNumber = index + 1;
    const line = lines[index]!.trim();
    if (!line) continue;

    if (line.startsWith('#')) {
      if (/^#EXTM3U/i.test(line)) {
        headerSeen = true;
        result.header = parseHeaderLine(line);
        continue;
      }
      if (/^#EXTINF:/i.test(line)) {
        if (pending) {
          result.errors.push(`Línea ${pending.line}: entrada #EXTINF sin URL`);
        }
        const { attrsText, title } = splitExtinf(line.slice('#EXTINF:'.length));
        pending = {
          attrs: parseAttributes(attrsText),
          title,
          line: lineNumber,
          headers: {},
          extgrp: null,
        };
        continue;
      }
      if (!pending) continue;
      if (/^#EXTVLCOPT:/i.test(line)) {
        const option = line.slice('#EXTVLCOPT:'.length).trim();
        const separator = option.indexOf('=');
        if (separator > 0) {
          const key = option.slice(0, separator).trim();
          const value = option.slice(separator + 1).trim();
          Object.assign(pending.headers, normalizeVlcHeader(key, value));
        }
        continue;
      }
      if (/^#KODIPROP:/i.test(line)) {
        const option = line.slice('#KODIPROP:'.length).trim();
        const separator = option.indexOf('=');
        if (separator > 0) {
          const key = option.slice(0, separator).trim().toLowerCase();
          const value = option.slice(separator + 1).trim();
          if (key === 'inputstream.adaptive.stream_headers' || key.endsWith('.stream_headers')) {
            Object.assign(pending.headers, parseKodiHeaders(value));
          }
        }
        continue;
      }
      if (/^#EXTGRP:/i.test(line)) {
        pending.extgrp = line.slice('#EXTGRP:'.length).trim() || null;
        continue;
      }
      // Otras etiquetas (#EXTVLCOPT sin valor, #EXTHTTP, comentarios...) se ignoran.
      continue;
    }

    if (!headerSeen) {
      headerSeen = true;
      result.errors.push(`Línea ${lineNumber}: falta la cabecera #EXTM3U`);
    }
    if (!pending) {
      result.errors.push(`Línea ${lineNumber}: URL sin #EXTINF`);
      continue;
    }
    const entry = buildEntry(pending, line, result.header, options, result.errors, lineNumber);
    pending = null;
    if (entry) result.entries.push(entry);
  }

  if (pending) {
    result.errors.push(`Línea ${pending.line}: entrada #EXTINF sin URL`);
  }
  return result;
}

export { channelDedupeKey };
