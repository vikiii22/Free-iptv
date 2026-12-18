import AsyncStorage from '@react-native-async-storage/async-storage';
import { useQuery } from '@tanstack/react-query';
import type { ColorScheme, ThemeColors, ThemeDefinition } from '@josetev/contracts';
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type PropsWithChildren,
} from 'react';
import { Platform, useColorScheme } from 'react-native';
import { API_BASE_URL } from '../config';
import { defaultTheme, resolveTheme } from './resolve';
import { buildTypography, type TextVariant } from './typography';

export type ThemeMode = 'dark' | 'light' | 'system';

const STORAGE_KEY = 'josetev.themeMode';

interface ThemeContextValue {
  theme: ThemeDefinition;
  colors: ThemeColors;
  radii: ThemeDefinition['radii'];
  scheme: ColorScheme;
  mode: ThemeMode;
  isDark: boolean;
  typography: Record<TextVariant, ReturnType<typeof buildTypography>[TextVariant]>;
  setMode: (mode: ThemeMode) => Promise<void>;
  refreshTheme: () => Promise<unknown>;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

async function fetchBootstrapTheme(): Promise<unknown | null> {
  const response = await fetch(`${API_BASE_URL}/public/bootstrap`, {
    headers: { Accept: 'application/json' },
  });
  if (!response.ok) throw new Error(`Bootstrap failed with ${response.status}`);
  const payload = (await response.json()) as { theme?: unknown };
  return payload?.theme ?? null;
}

function normalizeStoredMode(value: string | null): ThemeMode | null {
  return value === 'dark' || value === 'light' || value === 'system' ? value : null;
}

function applyWebTokens(theme: ThemeDefinition, colors: ThemeColors, scheme: ColorScheme): void {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return;
  const root = document.documentElement;
  for (const [key, value] of Object.entries(colors)) {
    root.style.setProperty(`--jv-${key}`, value);
  }
  root.style.setProperty('--jv-radius-sm', `${theme.radii.sm}px`);
  root.style.setProperty('--jv-radius-md', `${theme.radii.md}px`);
  root.style.setProperty('--jv-radius-lg', `${theme.radii.lg}px`);
  root.style.setProperty('--jv-radius-xl', `${theme.radii.xl}px`);
  root.style.setProperty('--jv-radius-pill', `${theme.radii.pill}px`);
  root.style.setProperty('--jv-font-scale', String(theme.fonts.scale));
  root.style.colorScheme = scheme;
  root.style.backgroundColor = colors.bg;
  if (document.body) {
    document.body.style.backgroundColor = colors.bg;
    document.body.style.color = colors.text;
  }
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', colors.bg);
}

export function ThemeProvider({ children }: PropsWithChildren): React.JSX.Element {
  const systemScheme = useColorScheme();
  const [mode, setModeState] = useState<ThemeMode>(() => defaultTheme.defaultScheme);
  const [hasLoadedStoredMode, setHasLoadedStoredMode] = useState(false);

  const bootstrapQuery = useQuery({
    queryKey: ['public', 'bootstrap', 'theme'],
    queryFn: fetchBootstrapTheme,
    staleTime: 5 * 60 * 1000,
    retry: 1,
  });

  useEffect(() => {
    let cancelled = false;
    AsyncStorage.getItem(STORAGE_KEY)
      .then((stored) => {
        if (cancelled) return;
        const normalized = normalizeStoredMode(stored);
        if (normalized) setModeState(normalized);
        setHasLoadedStoredMode(true);
      })
      .catch(() => {
        if (!cancelled) setHasLoadedStoredMode(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const theme = useMemo<ThemeDefinition>(() => {
    const remote = bootstrapQuery.data;
    return remote ? resolveTheme(defaultTheme, remote) : defaultTheme;
  }, [bootstrapQuery.data]);

  const scheme = useMemo<ColorScheme>(() => {
    const desired: ColorScheme =
      mode === 'system' ? (systemScheme === 'light' ? 'light' : 'dark') : mode;
    return theme.supportedSchemes.includes(desired) ? desired : theme.defaultScheme;
  }, [mode, systemScheme, theme]);

  const colors = theme.colorSchemes[scheme];
  const isDark = scheme === 'dark';
  const typography = useMemo(() => buildTypography(theme), [theme]);

  useEffect(() => {
    applyWebTokens(theme, colors, scheme);
  }, [theme, colors, scheme]);

  const setMode = useCallback(async (next: ThemeMode) => {
    setModeState(next);
    try {
      await AsyncStorage.setItem(STORAGE_KEY, next);
    } catch {
      // El modo sigue aplicado en memoria aunque no se pueda persistir.
    }
  }, []);

  const refreshTheme = useCallback(async () => bootstrapQuery.refetch(), [bootstrapQuery]);

  const value = useMemo<ThemeContextValue>(
    () => ({
      theme,
      colors,
      radii: theme.radii,
      scheme,
      mode,
      isDark,
      typography,
      setMode,
      refreshTheme,
    }),
    [theme, colors, scheme, mode, isDark, typography, setMode, refreshTheme, hasLoadedStoredMode],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const context = useContext(ThemeContext);
  if (!context) throw new Error('useTheme debe usarse dentro de ThemeProvider');
  return context;
}
