import { describe, expect, it } from 'vitest';
import { expandCatchupUrl } from './catchup.js';
import type { CatchupInfo } from '../sources/m3u/m3u.types.js';

const START = new Date('2026-12-18T12:00:00.000Z');
const END = new Date('2026-12-18T13:30:00.000Z');
const NOW = new Date('2026-12-18T15:00:00.000Z');

function catchup(overrides: Partial<CatchupInfo> = {}): CatchupInfo {
  return {
    supported: true,
    type: 'default',
    days: 7,
    sourceTemplate: null,
    timezone: 'UTC',
    correctionHours: 0,
    ...overrides,
  };
}

describe('expandCatchupUrl', () => {
  it('expande placeholders Unix, ISO, duración y offset', () => {
    const url = expandCatchupUrl({
      streamUrl: 'https://live.example/canal.m3u8',
      catchup: catchup({
        sourceTemplate:
          'https://arch.example/play?start=${start}&end=${end}&utc={utc}&utcend={utcend}&ts={timestamp}&dur={duration}&off={offset}&iso={start_iso}',
      }),
      startAt: START,
      endAt: END,
      now: NOW,
    });
    expect(url).toBe(
      'https://arch.example/play?start=1797595200&end=1797600600&utc=1797595200&utcend=1797600600&ts=1797595200&dur=5400&off=10800&iso=2026-12-18T12:00:00.000Z',
    );
  });

  it('formatea {start}/{end} en la zona del canal (Europe/Madrid) y UTC con {utc:...}', () => {
    const url = expandCatchupUrl({
      streamUrl: 'https://live.example/canal.m3u8',
      catchup: catchup({
        timezone: 'Europe/Madrid',
        sourceTemplate: 'https://arch.example/play?b={start}&e={end}&bu={utc:YmdHMS}&eu={utcend:yyyyMMddHHmmss}',
      }),
      startAt: START,
      endAt: END,
      now: NOW,
    });
    expect(url).toBe('https://arch.example/play?b=20261218130000&e=20261218143000&bu=20261218120000&eu=20261218133000');
  });

  it('aplica catchup-correction restando horas al inicio y fin', () => {
    const url = expandCatchupUrl({
      streamUrl: 'https://live.example/canal.m3u8',
      catchup: catchup({ correctionHours: 2, sourceTemplate: 'https://arch.example/p?b=${(b)yyyyMMddHHmmss}&u={utc}&off={offset}' }),
      startAt: START,
      endAt: END,
      now: NOW,
    });
    expect(url).toBe('https://arch.example/p?b=20261218100000&u=1797588000&off=18000');
    const append = expandCatchupUrl({
      streamUrl: 'https://live.example/canal.m3u8',
      catchup: catchup({ type: 'append', sourceTemplate: null, correctionHours: 2 }),
      startAt: START,
      endAt: END,
      now: NOW,
    });
    expect(append).toBe('https://live.example/canal.m3u8?utc=1797588000&lutc=1797606000');
  });

  it('concatena plantillas que empiezan por ? o & respetando la query del stream', () => {
    const withQuery = expandCatchupUrl({
      streamUrl: 'https://live.example/canal.m3u8?token=abc',
      catchup: catchup({ sourceTemplate: '?playseek={start}-{end}' }),
      startAt: START,
      endAt: END,
      now: NOW,
    });
    expect(withQuery).toBe('https://live.example/canal.m3u8?token=abc&playseek=20261218120000-20261218133000');

    const noQuery = expandCatchupUrl({
      streamUrl: 'https://live.example/canal.m3u8',
      catchup: catchup({ sourceTemplate: '&utc={utc}&lutc=${timestamp}' }),
      startAt: START,
      endAt: END,
      now: NOW,
    });
    expect(noQuery).toBe('https://live.example/canal.m3u8?utc=1797595200&lutc=1797595200');
  });

  it('modo append sin plantilla añade utc y lutc', () => {
    const url = expandCatchupUrl({
      streamUrl: 'https://live.example/canal.m3u8?x=1',
      catchup: catchup({ type: 'append', sourceTemplate: null }),
      startAt: START,
      endAt: END,
      now: NOW,
    });
    expect(url).toBe('https://live.example/canal.m3u8?x=1&utc=1797595200&lutc=1797606000');
  });

  it('devuelve null si no está soportado, no hay plantilla en modo default o la zona es inválida', () => {
    expect(
      expandCatchupUrl({
        streamUrl: 'https://live.example/canal.m3u8',
        catchup: catchup({ supported: false, sourceTemplate: 'https://arch.example/p?u={utc}' }),
        startAt: START,
        endAt: END,
        now: NOW,
      }),
    ).toBeNull();
    expect(
      expandCatchupUrl({
        streamUrl: 'https://live.example/canal.m3u8',
        catchup: catchup({ type: 'default', sourceTemplate: null }),
        startAt: START,
        endAt: END,
        now: NOW,
      }),
    ).toBeNull();
    const invalidTz = expandCatchupUrl({
      streamUrl: 'https://live.example/canal.m3u8',
      catchup: catchup({ timezone: 'Zona/Inventada', sourceTemplate: 'https://arch.example/p?b={start}' }),
      startAt: START,
      endAt: END,
      now: NOW,
    });
    expect(invalidTz).toBe('https://arch.example/p?b=20261218120000');
  });
});
