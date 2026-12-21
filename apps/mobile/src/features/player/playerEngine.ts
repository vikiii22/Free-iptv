export type PlayerEngineMode = 'auto' | 'native' | 'vlc';
export type ActiveEngine = 'native' | 'vlc';

const PLAYER_ENGINES: readonly PlayerEngineMode[] = ['auto', 'native', 'vlc'];

export function normalizePlayerEngine(value: unknown): PlayerEngineMode {
  return typeof value === 'string' && (PLAYER_ENGINES as readonly string[]).includes(value)
    ? (value as PlayerEngineMode)
    : 'auto';
}

export function isVlcAvailable(platform: string | undefined): boolean {
  return platform === 'android' || platform === 'ios';
}

export function initialPlayerEngine(mode: PlayerEngineMode, vlcAvailable: boolean): ActiveEngine {
  return mode === 'vlc' && vlcAvailable ? 'vlc' : 'native';
}

export function shouldFallbackToVlc(
  mode: PlayerEngineMode,
  current: ActiveEngine,
  vlcAvailable: boolean,
): boolean {
  return mode === 'auto' && current === 'native' && vlcAvailable;
}
