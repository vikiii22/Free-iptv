export const PLAYBACK_STALL_TIMEOUT_MS = 10_000;

export function hasPlaybackProgress(
  previousSeconds: number,
  currentSeconds: number,
  threshold = 0.25,
): boolean {
  const epsilon = 1e-6;
  return (
    Number.isFinite(currentSeconds) &&
    currentSeconds >= 0 &&
    currentSeconds - previousSeconds + epsilon >= threshold
  );
}

export function isPlaybackTimedOut(
  lastProgressAt: number,
  now: number,
  paused: boolean,
  ended: boolean,
  timeoutMs = PLAYBACK_STALL_TIMEOUT_MS,
): boolean {
  if (paused || ended) return false;
  return now - lastProgressAt >= timeoutMs;
}
