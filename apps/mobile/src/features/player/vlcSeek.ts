export function seekStepSeconds(durationSeconds: number): number {
  return durationSeconds < 120 ? 5 : 10;
}

export function clampSeekSeconds(positionSeconds: number, durationSeconds: number): number {
  const position = Number.isFinite(positionSeconds) ? positionSeconds : 0;
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) {
    return Math.max(0, position);
  }
  return Math.min(durationSeconds, Math.max(0, position));
}

export type TvSeekAction = 'increment' | 'decrement' | 'commit';

export function tvSeekAction(eventType: string): TvSeekAction | null {
  if (eventType === 'left') return 'decrement';
  if (eventType === 'right') return 'increment';
  if (eventType === 'select') return 'commit';
  return null;
}

export function previewSeekSeconds(
  positionSeconds: number,
  direction: -1 | 1,
  durationSeconds: number,
  previewSeconds?: number | null,
): number {
  const base = previewSeconds ?? positionSeconds;
  return clampSeekSeconds(base + direction * seekStepSeconds(durationSeconds), durationSeconds);
}
