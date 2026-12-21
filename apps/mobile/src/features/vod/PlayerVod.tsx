import React, { useCallback, useEffect, useRef, useState } from 'react';
import { initialPlayerEngine, shouldFallbackToVlc, type ActiveEngine } from '@/features/player/playerEngine';
import { usePlayerEngineMode } from '@/features/player/usePlayerEngine';
import { ExpoVodPlayer } from './ExpoVodPlayer';
import type { PlayerVodProps } from './playerVod.types';
import { VlcVodPlayer } from './VlcVodPlayer';
import { resolveVodFallbackStart } from './vodFallback';

/**
 * Reproductor VOD nativo adaptativo: ExoPlayer (expo-video) o VLC según
 * `playerEngine`, con fallback automático y reanudación en la última posición.
 */
export function PlayerVod(props: PlayerVodProps): React.JSX.Element {
  const { src, format, startPosition = 0 } = props;
  const { mode, vlcAvailable } = usePlayerEngineMode();
  const [engine, setEngine] = useState<ActiveEngine>(() => initialPlayerEngine(mode, vlcAvailable));
  const [vlcStartPosition, setVlcStartPosition] = useState(startPosition);
  const hasStartedRef = useRef(false);
  const lastPositionRef = useRef(startPosition);
  const onErrorRef = useRef(props.onError);
  onErrorRef.current = props.onError;
  const onPlayingRef = useRef(props.onPlaying);
  onPlayingRef.current = props.onPlaying;
  const onProgressRef = useRef(props.onProgress);
  onProgressRef.current = props.onProgress;
  const onEndedRef = useRef(props.onEnded);
  onEndedRef.current = props.onEnded;

  useEffect(() => {
    setEngine(initialPlayerEngine(mode, vlcAvailable));
    setVlcStartPosition(startPosition);
    hasStartedRef.current = false;
    lastPositionRef.current = startPosition;
  }, [src, format, startPosition, mode, vlcAvailable]);

  const handlePlaying = useCallback((): void => {
    hasStartedRef.current = true;
    onPlayingRef.current?.();
  }, []);

  const handleProgress = useCallback((positionSeconds: number, durationSeconds: number): void => {
    lastPositionRef.current = positionSeconds;
    onProgressRef.current?.(positionSeconds, durationSeconds);
  }, []);

  const handleEnded = useCallback((positionSeconds: number, durationSeconds: number): void => {
    onEndedRef.current?.(positionSeconds, durationSeconds);
  }, []);

  const handleError = useCallback(
    (message?: string): void => {
      if (engine === 'native' && shouldFallbackToVlc(mode, 'native', vlcAvailable)) {
        const decision = resolveVodFallbackStart({
          format,
          hasStarted: hasStartedRef.current,
          startPosition,
          lastPosition: lastPositionRef.current,
        });
        if (decision.allowVlc) {
          setVlcStartPosition(decision.startPosition);
          setEngine('vlc');
          return;
        }
      }
      onErrorRef.current?.(message ?? 'playback-error');
    },
    [engine, format, mode, startPosition, vlcAvailable],
  );

  const common = {
    ...props,
    onPlaying: handlePlaying,
    onProgress: handleProgress,
    onEnded: handleEnded,
    onError: handleError,
  };

  if (engine === 'vlc') {
    return (
      <VlcVodPlayer
        key={`vlc:${vlcStartPosition}:${src}`}
        {...common}
        startPosition={vlcStartPosition}
      />
    );
  }

  return <ExpoVodPlayer key={`native:${src}:${format}:${startPosition}`} {...common} />;
}
