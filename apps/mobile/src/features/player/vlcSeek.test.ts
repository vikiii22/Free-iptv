import test from 'node:test';
import assert from 'node:assert/strict';
import { clampSeekSeconds, seekStepSeconds } from './vlcSeek';

test('seekStepSeconds usa 10s y reduce a 5s en contenido corto', () => {
  assert.equal(seekStepSeconds(300), 10);
  assert.equal(seekStepSeconds(120), 10);
  assert.equal(seekStepSeconds(119), 5);
  assert.equal(seekStepSeconds(0), 5);
});

test('clampSeekSeconds limita la posición al rango válido', () => {
  assert.equal(clampSeekSeconds(-5, 100), 0);
  assert.equal(clampSeekSeconds(120, 100), 100);
  assert.equal(clampSeekSeconds(42.5, 100), 42.5);
  assert.equal(clampSeekSeconds(30, 0), 30);
  assert.equal(clampSeekSeconds(-3, 0), 0);
});
