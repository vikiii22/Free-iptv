import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

function read(file: string): string {
  return readFileSync(new URL(file, import.meta.url), 'utf8');
}

test('VlcSeekBar atrapa el foco izquierda/derecha para hacer seek con D-pad', () => {
  const source = read('./VlcSeekBar.tsx');
  assert.match(source, /TVFocusGuideView/);
  assert.match(source, /trapFocusLeft/);
  assert.match(source, /trapFocusRight/);
  assert.match(source, /tvSeekAction/);
  assert.match(source, /previewSeekSeconds/);
});

test('VlcPlayerControls no enfoca el fondo y da foco visible e inicial en TV', () => {
  const source = read('./VlcPlayerControls.tsx');
  assert.match(source, /accessibilityLabel=\{t\('player\.videoArea'\)\}[\s\S]{0,200}focusable=\{false\}/);
  assert.match(source, /hasTVPreferredFocus=\{fullscreen\}/);
  assert.match(source, /player\.showControls/);
  assert.match(source, /trackButtonStyle\(focused/);
  assert.match(source, /centerButtonStyle\(focused/);
});
