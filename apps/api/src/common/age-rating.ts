/**
 * Escala única de edad mínima recomendada (0–18) para TMDB, M3U y control parental.
 * Un valor desconocido devuelve null; a efectos de bloqueo parental se trata como 18.
 */
const ZERO = new Set(['TP', 'T', 'TV-Y', 'TV-Y7', 'TV-G', 'G', 'U', 'A', 'ALL', 'TODO', '0']);
const SEVEN = new Set(['PG', 'TV-PG', '7', '+7', '7+']);
const TWELVE = new Set(['PG-13', '12A', '12', '+12', '12+']);
const FOURTEEN = new Set(['TV-14', '14', '+14', '14+']);
const EIGHTEEN = new Set(['R', 'TV-MA', 'NC-17', 'X', 'MA', 'MA-17', '18', '+18', '18+']);

export function parseAgeRating(raw: unknown): number | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw)) return null;
    return Math.min(18, Math.max(0, Math.round(raw)));
  }
  const value = String(raw).trim().toUpperCase().replace(/\s+/g, '');
  if (!value) return null;
  if (ZERO.has(value)) return 0;
  if (SEVEN.has(value)) return 7;
  if (TWELVE.has(value)) return 12;
  if (FOURTEEN.has(value)) return 14;
  if (EIGHTEEN.has(value)) return 18;
  const numeric = /^\+?(\d{1,2})\+?$/.exec(value);
  if (numeric) {
    const parsed = Number(numeric[1]);
    return Math.min(18, Math.max(0, parsed));
  }
  const aged = /^(\d{1,2})A$/.exec(value);
  if (aged) return Math.min(18, Math.max(0, Number(aged[1])));
  return null;
}

export function effectiveAgeRating(value: number | null | undefined): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 18;
  return Math.min(18, Math.max(0, Math.round(value)));
}
