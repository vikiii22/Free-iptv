import { useEffect, useRef } from 'react';
import { PLAYBACK_STALL_TIMEOUT_MS, PlaybackWatchdogCore } from './playbackWatchdog';

export interface PlaybackWatchdogOptions {
  active: boolean;
  paused: boolean;
  ended: boolean;
  positionSeconds: () => number;
  onTimeout: () => void;
  timeoutMs?: number;
  /** Cambia cuando el reproductor hace un seek explícito para reiniciar el watchdog. */
  resetKey?: number;
}

/**
 * Vigila que la posición avance mientras la reproducción está activa.
 * No cuenta el tiempo en pausa explícita ni tras finalizar; un seek/backjump
 * también reinicia el cómputo.
 */
export function usePlaybackWatchdog({
  active,
  paused,
  ended,
  positionSeconds,
  onTimeout,
  timeoutMs = PLAYBACK_STALL_TIMEOUT_MS,
  resetKey = 0,
}: PlaybackWatchdogOptions): void {
  const positionRef = useRef(positionSeconds);
  positionRef.current = positionSeconds;
  const onTimeoutRef = useRef(onTimeout);
  onTimeoutRef.current = onTimeout;
  const pausedRef = useRef(paused);
  pausedRef.current = paused;
  const endedRef = useRef(ended);
  endedRef.current = ended;
  const coreRef = useRef<PlaybackWatchdogCore | null>(null);
  if (coreRef.current === null) {
    coreRef.current = new PlaybackWatchdogCore(positionSeconds(), Date.now());
  }

  useEffect(() => {
    coreRef.current?.reset(positionRef.current(), Date.now());
  }, [active, paused, ended, resetKey]);

  useEffect(() => {
    if (!active) return undefined;
    const interval = setInterval(() => {
      const core = coreRef.current;
      if (!core) return;
      const timedOut = core.tick(
        positionRef.current(),
        Date.now(),
        pausedRef.current,
        endedRef.current,
        timeoutMs,
      );
      if (timedOut) onTimeoutRef.current();
    }, 500);
    return () => clearInterval(interval);
  }, [active, timeoutMs]);
}
