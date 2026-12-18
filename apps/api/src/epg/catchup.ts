import type { CatchupInfo } from '../sources/m3u/m3u.types.js';

export interface CatchupExpansionInput {
  streamUrl: string;
  catchup: CatchupInfo;
  startAt: Date;
  endAt: Date;
  now?: Date;
}

function compactUtc(date: Date): string {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  const hour = String(date.getUTCHours()).padStart(2, '0');
  const minute = String(date.getUTCMinutes()).padStart(2, '0');
  const second = String(date.getUTCSeconds()).padStart(2, '0');
  return `${year}${month}${day}${hour}${minute}${second}`;
}

function compactInTimeZone(date: Date, timeZone: string): string {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(date);
    const get = (type: string): string => parts.find((part) => part.type === type)?.value ?? '';
    return `${get('year')}${get('month')}${get('day')}${get('hour')}${get('minute')}${get('second')}`;
  } catch {
    return compactUtc(date);
  }
}

function appendToUrl(streamUrl: string, suffix: string): string {
  const clean = suffix.replace(/^[?&]+/, '');
  if (!clean) return streamUrl;
  if (streamUrl.includes('?')) {
    return `${streamUrl}${/[?&]$/.test(streamUrl) ? '' : '&'}${clean}`;
  }
  return `${streamUrl}?${clean}`;
}

/**
 * Expande la plantilla catch-up de una oferta siguiendo la semántica del spec (7.6).
 * Devuelve null si la oferta no soporta catch-up o no hay plantilla aplicable.
 */
export function expandCatchupUrl(input: CatchupExpansionInput): string | null {
  const { catchup, streamUrl } = input;
  if (!catchup.supported) return null;
  const now = input.now ?? new Date();
  const startUnix = Math.floor(input.startAt.getTime() / 1000);
  const endUnix = Math.floor(input.endAt.getTime() / 1000);
  const nowUnix = Math.floor(now.getTime() / 1000);
  const duration = Math.max(0, Math.round((input.endAt.getTime() - input.startAt.getTime()) / 1000));
  const offset = Math.max(0, Math.floor((now.getTime() - input.startAt.getTime()) / 1000));

  let template = catchup.sourceTemplate?.trim() || '';
  const type = (catchup.type ?? '').toLowerCase();
  if (!template) {
    if (type === 'append') {
      template = `?utc=${startUnix}&lutc=${nowUnix}`;
    } else {
      return null;
    }
  }

  const correctedStart = new Date(input.startAt.getTime() - catchup.correctionHours * 3_600_000);
  const correctedEnd = new Date(input.endAt.getTime() - catchup.correctionHours * 3_600_000);
  const timeZone = catchup.timezone || 'UTC';
  const cStartUnix = Math.floor(correctedStart.getTime() / 1000);
  const cEndUnix = Math.floor(correctedEnd.getTime() / 1000);

  const replacements: Record<string, string> = {
    '{utc}': String(cStartUnix),
    '{utcend}': String(cEndUnix),
    '{timestamp}': String(cStartUnix),
    '${start}': String(cStartUnix),
    '${end}': String(cEndUnix),
    '${timestamp}': String(cStartUnix),
    '${(b)timestamp}': String(cStartUnix),
    '${(e)timestamp}': String(cEndUnix),
    '${(b)unix}': String(cStartUnix),
    '${(e)unix}': String(cEndUnix),
    '${(b)epoch}': String(cStartUnix),
    '${(e)epoch}': String(cEndUnix),
    '${start_timestamp}': String(cStartUnix),
    '${end_timestamp}': String(cEndUnix),
    '{utc:YmdHMS}': compactUtc(correctedStart),
    '{utc:yyyyMMddHHmmss}': compactUtc(correctedStart),
    '{utcend:YmdHMS}': compactUtc(correctedEnd),
    '{utcend:yyyyMMddHHmmss}': compactUtc(correctedEnd),
    '{start}': compactInTimeZone(correctedStart, timeZone),
    '{end}': compactInTimeZone(correctedEnd, timeZone),
    '${(b)yyyyMMddHHmmss}': compactInTimeZone(correctedStart, timeZone),
    '${(e)yyyyMMddHHmmss}': compactInTimeZone(correctedEnd, timeZone),
    '{duration}': String(duration),
    '{offset}': String(offset),
    '{start_iso}': correctedStart.toISOString(),
    '{end_iso}': correctedEnd.toISOString(),
  };

  let expanded = template;
  for (const key of Object.keys(replacements).sort((first, second) => second.length - first.length)) {
    expanded = expanded.split(key).join(replacements[key]!);
  }

  let finalUrl: string;
  if (/^https?:\/\//i.test(expanded)) {
    finalUrl = expanded;
  } else if (expanded.startsWith('?') || expanded.startsWith('&')) {
    finalUrl = appendToUrl(streamUrl, expanded);
  } else {
    finalUrl = `${streamUrl.replace(/\/+$/, '')}/${expanded.replace(/^\/+/, '')}`;
  }
  try {
    const parsed = new URL(finalUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return finalUrl;
  } catch {
    return null;
  }
}
