import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Localization from 'expo-localization';
import i18n from 'i18next';
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type PropsWithChildren,
} from 'react';
import { initReactI18next, useTranslation } from 'react-i18next';
import { en } from './en';
import { es } from './es';

export type AppLanguage = 'es' | 'en';

const STORAGE_KEY = 'josetev.language';

if (!i18n.isInitialized) {
  void i18n.use(initReactI18next).init({
    resources: {
      es: { translation: es },
      en: { translation: en },
    },
    lng: 'es',
    fallbackLng: 'es',
    keySeparator: false,
    nsSeparator: false,
    interpolation: { escapeValue: false },
    react: { useSuspense: false },
  });
}

interface I18nContextValue {
  language: AppLanguage;
  t: (key: string, vars?: Record<string, unknown>) => string;
  setLanguage: (language: AppLanguage) => Promise<void>;
}

const I18nContext = createContext<I18nContextValue | null>(null);

function normalizeLanguage(value: string | null | undefined): AppLanguage | null {
  if (!value) return null;
  const normalized = value.toLowerCase();
  if (normalized.startsWith('es')) return 'es';
  if (normalized.startsWith('en')) return 'en';
  return null;
}

function detectDeviceLanguage(): AppLanguage {
  try {
    const locales = Localization.getLocales();
    return normalizeLanguage(locales[0]?.languageCode) ?? 'es';
  } catch {
    return 'es';
  }
}

export function I18nProvider({ children }: PropsWithChildren): React.JSX.Element {
  const { t: translate, i18n: instance } = useTranslation();
  const [language, setLanguageState] = useState<AppLanguage>(() => normalizeLanguage(instance.language) ?? 'es');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      let next: AppLanguage | null = null;
      try {
        next = normalizeLanguage(await AsyncStorage.getItem(STORAGE_KEY));
      } catch {
        next = null;
      }
      if (!next) next = detectDeviceLanguage();
      if (cancelled) return;
      if (instance.language !== next) await instance.changeLanguage(next);
      if (!cancelled) setLanguageState(next);
    })().catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [instance]);

  const setLanguage = useCallback(
    async (next: AppLanguage) => {
      setLanguageState(next);
      await instance.changeLanguage(next);
      try {
        await AsyncStorage.setItem(STORAGE_KEY, next);
      } catch {
        // El idioma queda aplicado en memoria.
      }
    },
    [instance],
  );

  const value = useMemo<I18nContextValue>(
    () => ({
      language,
      t: (key, vars) => String(translate(key, vars as never)),
      setLanguage,
    }),
    [language, translate, setLanguage],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  const context = useContext(I18nContext);
  if (!context) throw new Error('useI18n debe usarse dentro de I18nProvider');
  return context;
}
