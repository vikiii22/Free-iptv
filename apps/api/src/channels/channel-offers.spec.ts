import { describe, expect, it } from 'vitest';
import {
  getOffersByPriority,
  pickActiveOffer,
  pickPlayableOffer,
  type OfferLike,
  type SourcePriorityLike,
} from './channel-offers.js';

interface TestOffer extends OfferLike {
  label: string;
}

function source(id: string, priority: number, enabled = true, createdAt = '2026-01-01T00:00:00.000Z'): SourcePriorityLike {
  return { id, priority, enabled, createdAt };
}

function offer(sourceId: string, label: string, healthy: boolean | null = null): TestOffer {
  return { sourceId, label, healthy };
}

describe('selección de ofertas de canal', () => {
  it('elige la fuente habilitada con menor número de prioridad', () => {
    const offers = [offer('b', 'B'), offer('a', 'A'), offer('c', 'C')];
    const sources = new Map([
      ['a', source('a', 20)],
      ['b', source('b', 10)],
      ['c', source('c', 30)],
    ]);
    expect(pickActiveOffer(offers, sources)?.label).toBe('B');
  });

  it('desempata por createdAt y luego por id', () => {
    const offers = [offer('b', 'B'), offer('a', 'A')];
    const sources = new Map([
      ['a', source('a', 10, true, '2026-02-01T00:00:00.000Z')],
      ['b', source('b', 10, true, '2026-01-01T00:00:00.000Z')],
    ]);
    expect(pickActiveOffer(offers, sources)?.label).toBe('B');

    const tie = new Map([
      ['a', source('a', 10, true, '2026-01-01T00:00:00.000Z')],
      ['b', source('b', 10, true, '2026-01-01T00:00:00.000Z')],
    ]);
    expect(pickActiveOffer(offers, tie)?.label).toBe('A');
  });

  it('ignora ofertas de fuentes deshabilitadas o inexistentes', () => {
    const offers = [offer('off', 'Off'), offer('missing', 'Missing'), offer('on', 'On')];
    const sources = new Map([
      ['off', source('off', 1, false)],
      ['on', source('on', 50)],
    ]);
    expect(pickActiveOffer(offers, sources)?.label).toBe('On');
  });

  it('prefiere una oferta sana aunque tenga peor prioridad', () => {
    const offers = [offer('a', 'A', false), offer('b', 'B', true)];
    const sources = new Map([
      ['a', source('a', 1)],
      ['b', source('b', 10)],
    ]);
    expect(pickActiveOffer(offers, sources)?.label).toBe('B');
  });

  it('si todas las ofertas están marcadas como caídas devuelve la de mayor prioridad para reintentar', () => {
    const offers = [offer('b', 'B', false), offer('a', 'A', false)];
    const sources = new Map([
      ['a', source('a', 5)],
      ['b', source('b', 1)],
    ]);
    expect(pickActiveOffer(offers, sources)?.label).toBe('B');
  });

  it('getOffersByPriority ordena todas las ofertas habilitadas sin mirar salud', () => {
    const offers = [offer('c', 'C', true), offer('a', 'A', false), offer('b', 'B')];
    const sources = new Map([
      ['a', source('a', 5)],
      ['b', source('b', 1)],
      ['c', source('c', 10)],
    ]);
    expect(getOffersByPriority(offers, sources).map((item) => item.label)).toEqual(['B', 'A', 'C']);
  });

  it('devuelve null sin ofertas o sin fuentes habilitadas', () => {
    expect(pickActiveOffer([], new Map())).toBeNull();
    expect(pickActiveOffer([offer('a', 'A')], new Map([['a', source('a', 1, false)]]))).toBeNull();
  });

  it('pickPlayableOffer no devuelve ofertas marcadas como caídas y usa la siguiente sana', () => {
    const sources = new Map([
      ['a', source('a', 1)],
      ['b', source('b', 10)],
      ['off', source('off', 0, false)],
    ]);
    expect(pickPlayableOffer([offer('a', 'A', false), offer('b', 'B', true)], sources)?.label).toBe('B');
    expect(pickPlayableOffer([offer('a', 'A', false), offer('b', 'B', false)], sources)).toBeNull();
    expect(pickPlayableOffer([offer('off', 'Off', true)], sources)).toBeNull();
    expect(pickPlayableOffer([offer('b', 'B', null)], sources)?.label).toBe('B');
  });
});
