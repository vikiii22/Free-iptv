import { describe, expect, it } from 'vitest';
import { effectiveAgeRating, parseAgeRating } from './age-rating.js';

describe('parseAgeRating', () => {
  it('mapea certificaciones M3U, españolas y MPAA/TV a la escala 0–18', () => {
    expect(parseAgeRating('TP')).toBe(0);
    expect(parseAgeRating('TV-Y')).toBe(0);
    expect(parseAgeRating('G')).toBe(0);
    expect(parseAgeRating('A')).toBe(0);
    expect(parseAgeRating('PG')).toBe(7);
    expect(parseAgeRating('TV-PG')).toBe(7);
    expect(parseAgeRating('+7')).toBe(7);
    expect(parseAgeRating('+12')).toBe(12);
    expect(parseAgeRating('12')).toBe(12);
    expect(parseAgeRating('12A')).toBe(12);
    expect(parseAgeRating('PG-13')).toBe(12);
    expect(parseAgeRating('TV-14')).toBe(14);
    expect(parseAgeRating('16')).toBe(16);
    expect(parseAgeRating('R')).toBe(18);
    expect(parseAgeRating('TV-MA')).toBe(18);
    expect(parseAgeRating('NC-17')).toBe(18);
    expect(parseAgeRating('18+')).toBe(18);
    expect(parseAgeRating('  +12 ')).toBe(12);
  });

  it('devuelve null para valores vacíos o desconocidos y satura a 18', () => {
    expect(parseAgeRating('')).toBeNull();
    expect(parseAgeRating(null)).toBeNull();
    expect(parseAgeRating(undefined)).toBeNull();
    expect(parseAgeRating('desconocido')).toBeNull();
    expect(parseAgeRating('TV-XXX')).toBeNull();
    expect(parseAgeRating(25)).toBe(18);
    expect(parseAgeRating('25')).toBe(18);
    expect(parseAgeRating(7)).toBe(7);
  });
});

describe('effectiveAgeRating', () => {
  it('trata desconocido como 18 y respeta el rango 0–18', () => {
    expect(effectiveAgeRating(null)).toBe(18);
    expect(effectiveAgeRating(undefined)).toBe(18);
    expect(effectiveAgeRating(Number.NaN)).toBe(18);
    expect(effectiveAgeRating(0)).toBe(0);
    expect(effectiveAgeRating(12)).toBe(12);
    expect(effectiveAgeRating(30)).toBe(18);
    expect(effectiveAgeRating(-3)).toBe(0);
  });
});
