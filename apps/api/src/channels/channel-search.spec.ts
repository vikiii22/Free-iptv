import { describe, expect, it } from 'vitest';
import { buildChannelSearchPattern } from './channel-search.js';

function matches(query: string, value: string): boolean {
  const pattern = buildChannelSearchPattern(query);
  return pattern !== null && new RegExp(pattern, 'i').test(value);
}

describe('buildChannelSearchPattern', () => {
  it('ignora acentos y mayúsculas', () => {
    expect(matches('espana', 'ESPAÑA | M+ LaLigaTV (FHD)(B)')).toBe(true);
    expect(matches('ESPAÑA', 'espana | canal')).toBe(true);
    expect(matches('tele', 'Téle Uno')).toBe(true);
  });

  it('ignora espacios y signos entre palabras', () => {
    expect(matches('laliga tv', 'ESPAÑA | M+ LaLigaTV (FHD)(B)')).toBe(true);
    expect(matches('m+ laliga', 'ESPAÑA | M+ LaLigaTV (FHD)(B)')).toBe(true);
    expect(matches('m+ laliga', 'ESPAÑA | LALIGA TV HYPERMOTION')).toBe(false);
  });

  it('exige todos los tokens en orden', () => {
    expect(matches('espana fhd', 'ESPAÑA | M+ LaLigaTV (FHD)(B)')).toBe(true);
    expect(matches('fhd espana', 'ESPAÑA | M+ LaLigaTV (FHD)(B)')).toBe(false);
    expect(matches('canal x', 'Canal Xtream Uno')).toBe(true);
    expect(matches('   ', 'Canal Xtream Uno')).toBe(false);
  });
});
