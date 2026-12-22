import { useCallback, useEffect, useRef, useState } from 'react';
import { BackHandler, Platform } from 'react-native';
import { useTvImmersive } from '@/components/layout/TvImmersiveContext';

export interface TvVodFullscreenOptions {
  active: boolean;
  resetKey?: string | null;
}

export interface TvVodFullscreenController {
  tvFullscreen: boolean;
  setTvFullscreen: (value: boolean | ((current: boolean) => boolean)) => void;
  handlePlaying: () => void;
  toggleFullscreen: () => void;
}

/**
 * Pantalla completa automática al arrancar la reproducción VOD en TV.
 * `Back` sale primero de pantalla completa; el modo inmersivo oculta la sidebar.
 */
export function useTvVodFullscreen({
  active,
  resetKey,
}: TvVodFullscreenOptions): TvVodFullscreenController {
  const { setImmersive } = useTvImmersive();
  const [tvFullscreen, setTvFullscreen] = useState(false);
  const autoFullscreenDoneRef = useRef(false);

  useEffect(() => {
    if (!active) {
      autoFullscreenDoneRef.current = false;
      setTvFullscreen(false);
      return;
    }
    autoFullscreenDoneRef.current = false;
  }, [active, resetKey]);

  useEffect(() => {
    setImmersive(tvFullscreen);
    return () => {
      setImmersive(false);
    };
  }, [setImmersive, tvFullscreen]);

  useEffect(() => {
    if (!tvFullscreen) return undefined;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      setTvFullscreen(false);
      return true;
    });
    return () => subscription.remove();
  }, [tvFullscreen]);

  const handlePlaying = useCallback((): void => {
    if (!Platform.isTV || autoFullscreenDoneRef.current) return;
    autoFullscreenDoneRef.current = true;
    setTvFullscreen(true);
  }, []);

  const toggleFullscreen = useCallback((): void => {
    setTvFullscreen((current) => !current);
  }, []);

  return { tvFullscreen, setTvFullscreen, handlePlaying, toggleFullscreen };
}
