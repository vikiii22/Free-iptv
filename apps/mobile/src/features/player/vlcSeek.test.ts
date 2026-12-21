import test from 'node:test';
import assert from 'node:assert/strict';
import { clampSeekSeconds, previewSeekSeconds, seekStepSeconds, tvSeekAction } from './vlcSeek';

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

test('previewSeekSeconds mueve la vista previa ±10s (±5s en cortos) y la acota', () => {
  assert.equal(previewSeekSeconds(30, 1, 300), 40);
  assert.equal(previewSeekSeconds(30, -1, 300), 20);
  assert.equal(previewSeekSeconds(3, -1, 300), 0);
  assert.equal(previewSeekSeconds(295, 1, 300), 300);
  assert.equal(previewSeekSeconds(30, 1, 100), 35);
  assert.equal(previewSeekSeconds(30, 1, 300, 80), 90);
  assert.equal(previewSeekSeconds(30, -1, 300, 5), 0);
});

test('tvSeekAction distingue ajuste con izquierda/derecha y confirmación con select', () => {
  assert.equal(tvSeekAction('left'), 'decrement');
  assert.equal(tvSeekAction('right'), 'increment');
  assert.equal(tvSeekAction('select'), 'commit');
  assert.equal(tvSeekAction('up'), null);
});
