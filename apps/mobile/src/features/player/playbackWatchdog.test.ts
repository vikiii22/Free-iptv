import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PLAYBACK_STALL_TIMEOUT_MS,
  PlaybackWatchdogCore,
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

test('PlaybackWatchdogCore no cuenta la pausa larga ni dispara al reanudar', () => {
  const core = new PlaybackWatchdogCore(20, 0);
  assert.equal(core.tick(20, 15_000, true, false), false);
  assert.equal(core.tick(20, 15_500, true, false), false);
  core.reset(20, 15_500);
  assert.equal(core.tick(20, 15_600, false, false), false);
  assert.equal(core.tick(20, 25_400, false, false), false);
  assert.equal(core.tick(20, 25_600, false, false), true);
});

test('PlaybackWatchdogCore reinicia el watchdog tras un seek hacia atrás', () => {
  const core = new PlaybackWatchdogCore(300, 0);
  assert.equal(core.tick(60, 2_000, false, false), false);
  assert.equal(core.tick(71, 12_000, false, false), false);
  assert.equal(core.tick(71, 21_999, false, false), false);
  assert.equal(core.tick(71, 22_000, false, false), true);
});

test('PlaybackWatchdogCore dispara una sola vez y se reinicia con reset', () => {
  const core = new PlaybackWatchdogCore(0, 0);
  assert.equal(core.tick(0, 9_999, false, false), false);
  assert.equal(core.tick(0, 10_000, false, false), true);
  assert.equal(core.tick(0, 11_000, false, false), false);
  core.reset(0, 11_000);
  assert.equal(core.tick(0, 21_000, false, false), true);
});

test('PlaybackWatchdogCore no dispara en ended y reanuda el cómputo al reanudar', () => {
  const core = new PlaybackWatchdogCore(5, 0);
  assert.equal(core.tick(5, 20_000, false, true), false);
  core.reset(5, 20_500);
  assert.equal(core.tick(5, 20_500, false, false), false);
  assert.equal(core.tick(5, 30_499, false, false), false);
  assert.equal(core.tick(5, 30_500, false, false), true);
});
