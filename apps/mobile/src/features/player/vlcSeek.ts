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
