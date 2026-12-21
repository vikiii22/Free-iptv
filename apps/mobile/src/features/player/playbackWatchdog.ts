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

/**
 * Estado del watchdog independiente de React para poder probarlo con tiempos
 * controlados: pausa, fin, seeks hacia atrás y congelaciones de posición.
 */
export class PlaybackWatchdogCore {
  private lastPosition: number;
  private lastProgressAt: number;
  private fired = false;

  constructor(positionSeconds: number, now: number) {
    this.lastPosition = positionSeconds;
    this.lastProgressAt = now;
  }

  reset(positionSeconds: number, now: number): void {
    this.lastPosition = positionSeconds;
    this.lastProgressAt = now;
    this.fired = false;
  }

  tick(
    positionSeconds: number,
    now: number,
    paused: boolean,
    ended: boolean,
    timeoutMs = PLAYBACK_STALL_TIMEOUT_MS,
  ): boolean {
    if (paused || ended) {
      this.lastPosition = positionSeconds;
      this.lastProgressAt = now;
      return false;
    }
    // Un salto hacia atrás es un seek/reconexión: reinicia el cómputo para no
    // marcar como colgada una reproducción que ya está avanzando de nuevo.
    if (positionSeconds < this.lastPosition || hasPlaybackProgress(this.lastPosition, positionSeconds)) {
      this.lastPosition = positionSeconds;
      this.lastProgressAt = now;
      return false;
    }
    if (!this.fired && isPlaybackTimedOut(this.lastProgressAt, now, paused, ended, timeoutMs)) {
      this.fired = true;
      return true;
    }
    return false;
  }
}
