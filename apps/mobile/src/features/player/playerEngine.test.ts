import test from 'node:test';
import assert from 'node:assert/strict';
import {
  initialPlayerEngine,
  isVlcAvailable,
  normalizePlayerEngine,
  shouldFallbackToVlc,
} from './playerEngine';

test('normalizePlayerEngine acepta valores válidos y cae a auto para inválidos', () => {
  assert.equal(normalizePlayerEngine('auto'), 'auto');
  assert.equal(normalizePlayerEngine('native'), 'native');
  assert.equal(normalizePlayerEngine('vlc'), 'vlc');
  assert.equal(normalizePlayerEngine('exoplayer'), 'auto');
  assert.equal(normalizePlayerEngine(undefined), 'auto');
  assert.equal(normalizePlayerEngine(null), 'auto');
});

test('isVlcAvailable solo está disponible en plataformas nativas Android/iOS', () => {
  assert.equal(isVlcAvailable('android'), true);
  assert.equal(isVlcAvailable('ios'), true);
  assert.equal(isVlcAvailable('web'), false);
  assert.equal(isVlcAvailable('windows'), false);
});

test('initialPlayerEngine respeta el modo y la disponibilidad de VLC', () => {
  assert.equal(initialPlayerEngine('auto', true), 'native');
  assert.equal(initialPlayerEngine('native', true), 'native');
  assert.equal(initialPlayerEngine('vlc', true), 'vlc');
  assert.equal(initialPlayerEngine('auto', false), 'native');
  assert.equal(initialPlayerEngine('vlc', false), 'native');
});

test('shouldFallbackToVlc solo aplica en modo auto al fallar el motor nativo con VLC disponible', () => {
  assert.equal(shouldFallbackToVlc('auto', 'native', true), true);
  assert.equal(shouldFallbackToVlc('auto', 'vlc', true), false);
  assert.equal(shouldFallbackToVlc('native', 'native', true), false);
  assert.equal(shouldFallbackToVlc('vlc', 'native', true), false);
  assert.equal(shouldFallbackToVlc('auto', 'native', false), false);
});
