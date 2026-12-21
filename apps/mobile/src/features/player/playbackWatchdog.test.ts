import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PLAYBACK_STALL_TIMEOUT_MS,
  hasPlaybackProgress,
  isPlaybackTimedOut,
} from './playbackWatchdog';

test('hasPlaybackProgress detecta avances reales por encima del umbral', () => {
  assert.equal(hasPlaybackProgress(10, 10.1), false);
  assert.equal(hasPlaybackProgress(10, 10.25), true);
  assert.equal(hasPlaybackProgress(10, 10.3), true);
  assert.equal(hasPlaybackProgress(10, 10.2, 0.2), true);
  assert.equal(hasPlaybackProgress(10, 9.5), false);
});

test('isPlaybackTimedOut dispara tras 10s sin progreso salvo pausa o fin', () => {
  assert.equal(PLAYBACK_STALL_TIMEOUT_MS, 10_000);
  assert.equal(isPlaybackTimedOut(1_000, 10_999, false, false), false);
  assert.equal(isPlaybackTimedOut(1_000, 11_000, false, false), true);
  assert.equal(isPlaybackTimedOut(1_000, 20_000, true, false), false);
  assert.equal(isPlaybackTimedOut(1_000, 20_000, false, true), false);
});
