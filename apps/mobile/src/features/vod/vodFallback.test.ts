import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveVodFallbackStart } from './vodFallback';

test('antes de empezar permite VLC en startPosition para cualquier formato', () => {
  for (const format of ['hls', 'file', 'transcode'] as const) {
    assert.deepEqual(
      resolveVodFallbackStart({
        format,
        hasStarted: false,
        startPosition: 12,
        lastPosition: 30,
      }),
      { allowVlc: true, startPosition: 12 },
    );
  }
});

test('tras empezar en hls/file reanuda VLC en la última posición conocida', () => {
  assert.deepEqual(
    resolveVodFallbackStart({ format: 'hls', hasStarted: true, startPosition: 12, lastPosition: 48 }),
    { allowVlc: true, startPosition: 48 },
  );
  assert.deepEqual(
    resolveVodFallbackStart({ format: 'file', hasStarted: true, startPosition: 0, lastPosition: 25.5 }),
    { allowVlc: true, startPosition: 25.5 },
  );
});

test('tras empezar en transcode no se hace fallback a mitad de reproducción', () => {
  assert.deepEqual(
    resolveVodFallbackStart({ format: 'transcode', hasStarted: true, startPosition: 0, lastPosition: 20 }),
    { allowVlc: false, startPosition: 20 },
  );
});
