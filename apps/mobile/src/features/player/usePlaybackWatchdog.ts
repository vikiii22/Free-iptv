import { useEffect, useRef } from 'react';
import {
  PLAYBACK_STALL_TIMEOUT_MS,
  hasPlaybackProgress,
  isPlaybackTimedOut,
} from './playbackWatchdog';

export interface PlaybackWatchdogOptions {
  active: boolean;
  paused: boolean;
  ended: boolean;
  positionSeconds: () => number;
  onTimeout: () => void;
  timeoutMs?: number;
}

/**
 * Vigila que la posición avance mientras la reproducción está activa.
 * No cuenta el tiempo en pausa explícita ni tras finalizar.
 */
export function usePlaybackWatchdog({
  active,
  paused,
  ended,
  positionSeconds,
  onTimeout,
  timeoutMs = PLAYBACK_STALL_TIMEOUT_MS,
}: PlaybackWatchdogOptions): void {
  const positionRef = useRef(positionSeconds);
  positionRef.current = positionSeconds;
  const onTimeoutRef = useRef(onTimeout);
  onTimeoutRef.current = onTimeout;
  const pausedRef = useRef(paused);
  pausedRef.current = paused;
  const endedRef = useRef(ended);
  endedRef.current = ended;
  const lastPositionRef = useRef(positionSeconds());
  const lastProgressAtRef = useRef(Date.now());
  const firedRef = useRef(false);

  useEffect(() => {
    lastPositionRef.current = positionRef.current();
    lastProgressAtRef.current = Date.now();
    firedRef.current = false;
  }, [active, paused, ended]);

  useEffect(() => {
    if (!active) return undefined;
    const interval = setInterval(() => {
      if (pausedRef.current || endedRef.current) {
        lastProgressAtRef.current = Date.now();
        return;
      }
      const current = positionRef.current();
      if (hasPlaybackProgress(lastPositionRef.current, current)) {
        lastPositionRef.current = current;
        lastProgressAtRef.current = Date.now();
        return;
      }
      if (
        !firedRef.current &&
        isPlaybackTimedOut(lastProgressAtRef.current, Date.now(), pausedRef.current, endedRef.current, timeoutMs)
      ) {
        firedRef.current = true;
        onTimeoutRef.current();
      }
    }, 500);
    return () => clearInterval(interval);
  }, [active, timeoutMs]);
}
