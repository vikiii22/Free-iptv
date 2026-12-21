export const DEFAULT_LIVE_BUFFER_SECONDS = 30;
export const MIN_LIVE_BUFFER_SECONDS = 5;
export const MAX_LIVE_BUFFER_SECONDS = 120;
export const LIVE_BUFFER_STEP_SECONDS = 5;

export function normalizeLiveBufferSeconds(value: unknown): number {
  const numeric =
    typeof value === 'number' && Number.isFinite(value) ? Math.round(value) : DEFAULT_LIVE_BUFFER_SECONDS;
  return Math.min(MAX_LIVE_BUFFER_SECONDS, Math.max(MIN_LIVE_BUFFER_SECONDS, numeric));
}

export function liveBufferPresets(): number[] {
  const values: number[] = [];
  for (let value = MIN_LIVE_BUFFER_SECONDS; value <= MAX_LIVE_BUFFER_SECONDS; value += LIVE_BUFFER_STEP_SECONDS) {
    values.push(value);
  }
  return values;
}
