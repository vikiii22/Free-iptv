import { XMLParser, XMLValidator } from 'fast-xml-parser';
import type { ParsedXmltv, XmltvChannel, XmltvProgramme } from './xmltv.types.js';

function asArray(value: unknown): unknown[] {
  if (value === undefined || value === null) return [];
  return Array.isArray(value) ? value : [value];
}

function textOf(value: unknown): string {
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (Array.isArray(value)) {
    for (const item of value) {
      const text = textOf(item);
      if (text) return text;
    }
    return '';
  }
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    if ('#text' in record) return textOf(record['#text']);
  }
  return '';
}

function attrOf(value: unknown, name: string): string | null {
  for (const item of asArray(value)) {
    if (item && typeof item === 'object') {
      const raw = (item as Record<string, unknown>)[`@_${name}`];
      if (typeof raw === 'string' && raw.trim()) return raw.trim();
      if (typeof raw === 'number') return String(raw);
    }
  }
  return null;
}

function firstText(value: unknown): string | null {
  const text = textOf(value);
  return text || null;
}

/**
 * Parsea fechas XMLTV `YYYYMMDDHHmmss [±HHMM]` (también sin segundos).
 * Sin offset se asume UTC. Devuelve null si la fecha es inválida.
 */
export function parseXmltvTime(raw: unknown): Date | null {
  if (typeof raw !== 'string') return null;
  const match = /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})?\s*(Z|[+-]\d{4})?$/.exec(raw.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6] ?? '0');
  if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59 || second > 59) {
    return null;
  }
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  if (day > daysInMonth) return null;

  let offsetMinutes = 0;
  const zone = match[7];
  if (zone && zone !== 'Z') {
    const sign = zone.startsWith('-') ? -1 : 1;
    const offsetHours = Number(zone.slice(1, 3));
    const offsetMins = Number(zone.slice(3, 5));
    if (offsetHours > 14 || offsetMins > 59) return null;
    offsetMinutes = sign * (offsetHours * 60 + offsetMins);
  }
  const utcMs = Date.UTC(year, month - 1, day, hour, minute, second) - offsetMinutes * 60_000;
  const date = new Date(utcMs);
  return Number.isNaN(date.getTime()) ? null : date;
}

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  parseTagValue: false,
  parseAttributeValue: false,
  trimValues: true,
  processEntities: true,
  isArray: (name) =>
    ['channel', 'programme', 'display-name', 'title', 'desc', 'category', 'rating', 'icon'].includes(name),
});

export function parseXmltv(xml: string): ParsedXmltv {
  const result: ParsedXmltv = { channels: [], programmes: [], errors: [] };
  if (!xml || !xml.trim()) return result;

  const validation = XMLValidator.validate(xml);
  if (validation !== true) {
    result.errors.push(`XMLTV mal formado: ${validation.err.msg} (línea ${validation.err.line})`);
    return result;
  }

  let parsed: unknown;
  try {
    parsed = parser.parse(xml);
  } catch (error) {
    result.errors.push(`No se pudo interpretar el XMLTV: ${error instanceof Error ? error.message : 'error'}`);
    return result;
  }
  const tv = (parsed as { tv?: Record<string, unknown> } | null)?.tv;
  if (!tv || typeof tv !== 'object') {
    result.errors.push('El documento no contiene un elemento raíz <tv>');
    return result;
  }

  for (const rawChannel of asArray(tv.channel)) {
    if (!rawChannel || typeof rawChannel !== 'object') continue;
    const record = rawChannel as Record<string, unknown>;
    const id = attrOf(rawChannel, 'id');
    if (!id) {
      result.errors.push('Canal XMLTV sin atributo id; se ignora');
      continue;
    }
    const displayName = firstText(record['display-name']);
    const icon = attrOf(record.icon, 'src');
    const channel: XmltvChannel = { id, displayName, icon };
    result.channels.push(channel);
  }

  for (const rawProgramme of asArray(tv.programme)) {
    if (!rawProgramme || typeof rawProgramme !== 'object') continue;
    const record = rawProgramme as Record<string, unknown>;
    const channelId = attrOf(rawProgramme, 'channel');
    const startAt = parseXmltvTime(attrOf(rawProgramme, 'start'));
    const endAt = parseXmltvTime(attrOf(rawProgramme, 'stop'));
    const title = firstText(record.title);
    if (!channelId || !startAt || !endAt || endAt.getTime() <= startAt.getTime()) {
      result.errors.push(`Programa XMLTV inválido (canal ${channelId ?? '?'}); se descarta`);
      continue;
    }
    if (!title) {
      result.errors.push(`Programa sin título en canal ${channelId}; se descarta`);
      continue;
    }
    const rating = attrOf(record.rating, 'system') !== undefined || textOf((asArray(record.rating)[0] as Record<string, unknown> | undefined)?.value)
      ? firstText((asArray(record.rating)[0] as Record<string, unknown> | undefined)?.value)
      : null;
    const programme: XmltvProgramme = {
      channelId,
      title,
      description: firstText(record.desc),
      category: firstText(record.category),
      icon: attrOf(record.icon, 'src'),
      rating,
      startAt,
      endAt,
    };
    result.programmes.push(programme);
  }

  return result;
}
