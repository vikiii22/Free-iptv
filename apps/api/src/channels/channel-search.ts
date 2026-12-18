import { normalizeName } from '../sources/m3u/m3u.classifier.js';

const CHAR_VARIANTS: Record<string, string> = {
  a: 'aáàäâãå',
  c: 'cçćč',
  d: 'dď',
  e: 'eéèëêē',
  i: 'iíìïîī',
  l: 'lł',
  n: 'nñń',
  o: 'oóòöôõø',
  r: 'rř',
  s: 'sšś',
  t: 'tť',
  u: 'uúùüû',
  y: 'yýÿ',
  z: 'zžź',
};

function tokenPattern(token: string): string {
  return [...token]
    .map((char) => {
      const variants = CHAR_VARIANTS[char];
      return variants ? `[${variants}]` : char;
    })
    .join('');
}

/**
 * Convierte una búsqueda libre en una regex sobre el nombre original:
 * - ignora mayúsculas/minúsculas y acentos (`espania` encuentra `ESPAÑA`)
 * - ignora espacios y signos entre palabras (`laliga tv` encuentra `LaLigaTV`)
 * - exige que los tokens aparezcan en orden (`m+ laliga` no casa con `HYPERMOTION`).
 */
export function buildChannelSearchPattern(query: string): string | null {
  const tokens = normalizeName(query).split(' ').filter(Boolean);
  if (tokens.length === 0) return null;
  return tokens.map(tokenPattern).join('.*');
}
