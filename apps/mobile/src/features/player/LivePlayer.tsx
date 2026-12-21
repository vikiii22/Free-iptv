import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ExpoLivePlayer } from './ExpoLivePlayer';
import {
  initialNativeLiveStage,
  initialVlcLiveStage,
  nativeLiveSource,
  nextNativeLiveStage,
  nextVlcLiveSource,
  type NativeLiveStage,
  type VlcLiveStage,
} from './nativePlayback';
import { initialPlayerEngine, shouldFallbackToVlc, type ActiveEngine } from './playerEngine';
import { usePlayerEngineMode } from './usePlayerEngine';
import type { LivePlayerProps } from './player.types';
import { VlcLivePlayer } from './VlcLivePlayer';

/**
 * Reproductor nativo adaptativo: ExoPlayer (expo-video) y VLC según el ajuste
 * `playerEngine` y con fallback automático de ExoPlayer a VLC.
 */
export function LivePlayer(props: LivePlayerProps): React.JSX.Element {
  const { src, directSrc, fallbackSrc, ...rest } = props;
  const { mode, vlcAvailable } = usePlayerEngineMode();
  const [engine, setEngine] = useState<ActiveEngine>(() => initialPlayerEngine(mode, vlcAvailable));
  const [nativeStage, setNativeStage] = useState<NativeLiveStage>(() =>
    initialNativeLiveStage({ proxyUrl: src, directProxyUrl: directSrc }),
  );
  const [vlcStage, setVlcStage] = useState<VlcLiveStage>(() => initialVlcLiveStage(directSrc));
  const onErrorRef = useRef(props.onError);
  onErrorRef.current = props.onError;

  useEffect(() => {
    setEngine(initialPlayerEngine(mode, vlcAvailable));
    setNativeStage(initialNativeLiveStage({ proxyUrl: src, directProxyUrl: directSrc }));
    setVlcStage(initialVlcLiveStage(directSrc));
  }, [src, directSrc, fallbackSrc, mode, vlcAvailable]);

  const handleEngineError = useCallback(
    (message?: string): void => {
      if (engine === 'native') {
        if (shouldFallbackToVlc(mode, 'native', vlcAvailable)) {
          setEngine('vlc');
          setVlcStage(initialVlcLiveStage(directSrc));
          return;
        }
        const next = nextNativeLiveStage(nativeStage, Boolean(fallbackSrc));
        if (next) {
          setNativeStage(next);
          return;
        }
        onErrorRef.current?.(message ?? 'playback-error');
        return;
      }

      const hasHls = Boolean(src) && (directSrc === undefined || src !== directSrc);
      const next = nextVlcLiveSource(vlcStage, hasHls);
      if (next) {
        setVlcStage(next);
        return;
      }
      onErrorRef.current?.(message ?? 'playback-error');
    },
    [directSrc, engine, fallbackSrc, mode, nativeStage, src, vlcAvailable, vlcStage],
  );

  if (engine === 'vlc') {
    const vlcSrc = vlcStage === 'direct' && directSrc ? directSrc : src;
    return (
      <VlcLivePlayer
        key={`vlc:${vlcStage}:${vlcSrc}`}
        {...rest}
        src={vlcSrc}
        onError={handleEngineError}
      />
    );
  }

  const nativeSource = nativeLiveSource(nativeStage, src, fallbackSrc, directSrc);
  return (
    <ExpoLivePlayer
      key={`native:${nativeStage}:${nativeSource.src}:${nativeSource.contentType}`}
      {...rest}
      src={nativeSource.src}
      contentType={nativeSource.contentType}
      onError={handleEngineError}
    />
  );
}
