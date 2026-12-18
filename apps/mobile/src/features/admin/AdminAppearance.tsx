import React, { useEffect, useState } from 'react';
import { Platform, ScrollView, StyleSheet, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  fetchAdminAppearance,
  resetAdminAppearance,
  updateAdminAppearance,
  uploadAdminAsset,
} from '@/api/admin';
import { translateApiError } from '@/api/errors';
import { Banner } from '@/components/ui/Banner';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Skeleton';
import { Text } from '@/components/ui/Text';
import { TextField } from '@/components/ui/TextField';
import { useI18n } from '@/i18n';
import { useTheme } from '@/theme/ThemeProvider';
import { Panel } from './adminShared';
import { pickWebFile } from './AdminSources';

function readPath(source: unknown, path: string[]): unknown {
  let current: unknown = source;
  for (const key of path) {
    if (!current || typeof current !== 'object') return undefined;
    current = (current as Record<string, unknown>)[key];
  }
  return current;
}

export function AdminAppearance(): React.JSX.Element {
  const { t, language } = useI18n();
  const { colors } = useTheme();
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ['admin', 'appearance'], queryFn: fetchAdminAppearance, staleTime: 15_000 });
  const [brandName, setBrandName] = useState('');
  const [titleEs, setTitleEs] = useState('');
  const [titleEn, setTitleEn] = useState('');
  const [taglineEs, setTaglineEs] = useState('');
  const [taglineEn, setTaglineEn] = useState('');
  const [darkPrimary, setDarkPrimary] = useState('#5A3FF0');
  const [lightPrimary, setLightPrimary] = useState('#5A3FF0');
  const [overrideText, setOverrideText] = useState('{}');
  const [initialized, setInitialized] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!query.data || initialized) return;
    const theme = query.data.theme;
    setBrandName(String(readPath(theme, ['brand', 'name']) ?? ''));
    setTitleEs(String(readPath(theme, ['login', 'title', 'es']) ?? ''));
    setTitleEn(String(readPath(theme, ['login', 'title', 'en']) ?? ''));
    setTaglineEs(String(readPath(theme, ['login', 'tagline', 'es']) ?? ''));
    setTaglineEn(String(readPath(theme, ['login', 'tagline', 'en']) ?? ''));
    setDarkPrimary(String(readPath(theme, ['colorSchemes', 'dark', 'primary']) ?? '#5A3FF0'));
    setLightPrimary(String(readPath(theme, ['colorSchemes', 'light', 'primary']) ?? '#5A3FF0'));
    setOverrideText(JSON.stringify(query.data.override ?? {}, null, 2));
    setInitialized(true);
  }, [query.data, initialized]);

  const run = async (key: string, work: () => Promise<string | void>): Promise<void> => {
    if (busy) return;
    setBusy(key);
    setError(null);
    setMessage(null);
    try {
      const result = await work();
      if (typeof result === 'string') setMessage(result);
      setInitialized(false);
      await queryClient.invalidateQueries({ queryKey: ['admin', 'appearance'] });
      await queryClient.invalidateQueries({ queryKey: ['public', 'bootstrap'] });
      await queryClient.invalidateQueries({ queryKey: ['theme'] });
    } catch (caught) {
      setError(translateApiError(caught, t));
    } finally {
      setBusy(null);
    }
  };

  const save = (): void => {
    void run('save', async () => {
      let base: Record<string, unknown> = {};
      try {
        const parsed = JSON.parse(overrideText || '{}') as unknown;
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) base = parsed as Record<string, unknown>;
        else throw new Error('json');
      } catch {
        throw new Error('INVALID_JSON');
      }
      const existingColors = (base.colorSchemes ?? {}) as Record<string, unknown>;
      const next: Record<string, unknown> = {
        ...base,
        brand: { ...(base.brand as Record<string, unknown> | undefined), name: brandName.trim() },
        login: {
          ...(base.login as Record<string, unknown> | undefined),
          title: { es: titleEs.trim(), en: titleEn.trim() },
          tagline: { es: taglineEs.trim(), en: taglineEn.trim() },
        },
        colorSchemes: {
          ...existingColors,
          dark: { ...((existingColors.dark as Record<string, unknown> | undefined) ?? {}), primary: darkPrimary.trim() },
          light: { ...((existingColors.light as Record<string, unknown> | undefined) ?? {}), primary: lightPrimary.trim() },
        },
      };
      await updateAdminAppearance(next);
      return t('admin.appearance.saved');
    }).catch((caught) => {
      if (caught instanceof Error && caught.message === 'INVALID_JSON') setError(t('admin.appearance.invalidJson'));
    });
  };

  const uploadAsset = (kind: 'logo' | 'favicon' | 'background'): void => {
    void run(`asset-${kind}`, async () => {
      const file = await pickWebFile('image/png,image/jpeg,image/webp,image/svg+xml,image/x-icon');
      if (!file) return;
      const result = await uploadAdminAsset(kind, file);
      let base: Record<string, unknown> = {};
      try {
        const parsed = JSON.parse(overrideText || '{}') as unknown;
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) base = parsed as Record<string, unknown>;
      } catch {
        base = {};
      }
      const next: Record<string, unknown> = { ...base };
      if (kind === 'logo' || kind === 'favicon') {
        next.brand = { ...(base.brand as Record<string, unknown> | undefined), [kind]: result.url };
      } else {
        const login = (base.login as Record<string, unknown> | undefined) ?? {};
        const background = (login.background as Record<string, unknown> | undefined) ?? {};
        next.login = { ...login, background: { ...background, type: 'image', imageUrl: result.url } };
      }
      setOverrideText(JSON.stringify(next, null, 2));
      return t('admin.appearance.assetUploaded', { url: result.url });
    });
  };

  const reset = (): void => {
    void run('reset', async () => {
      await resetAdminAppearance();
      return t('admin.appearance.resetDone');
    });
  };

  return (
    <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false} testID="admin-appearance">
      <Text variant="h2">{t('admin.appearance.title')}</Text>
      {error ? <Banner kind="error" message={error} /> : null}
      {message ? <Banner kind="success" message={message} /> : null}
      {query.isLoading ? <Skeleton height={160} radius={12} /> : null}
      <Panel title={t('admin.appearance.brand')} testID="admin-appearance-panel">
        <TextField testID="admin-appearance-brand" label={t('admin.appearance.brandName')} value={brandName} onChangeText={setBrandName} />
        <TextField label={`${t('admin.appearance.loginTitle')} (ES)`} value={titleEs} onChangeText={setTitleEs} />
        <TextField label={`${t('admin.appearance.loginTitle')} (EN)`} value={titleEn} onChangeText={setTitleEn} />
        <TextField label={`${t('admin.appearance.loginTagline')} (ES)`} value={taglineEs} onChangeText={setTaglineEs} />
        <TextField label={`${t('admin.appearance.loginTagline')} (EN)`} value={taglineEn} onChangeText={setTaglineEn} />
        <View style={styles.colorsRow}>
          <View style={styles.colorField}>
            <TextField testID="admin-appearance-dark-primary" label={t('admin.appearance.darkPrimary')} value={darkPrimary} onChangeText={setDarkPrimary} autoCapitalize="characters" />
            <View style={[styles.swatch, { backgroundColor: /^#[0-9a-fA-F]{6}$/.test(darkPrimary) ? darkPrimary : colors.border, borderColor: colors.border }]} />
          </View>
          <View style={styles.colorField}>
            <TextField testID="admin-appearance-light-primary" label={t('admin.appearance.lightPrimary')} value={lightPrimary} onChangeText={setLightPrimary} autoCapitalize="characters" />
            <View style={[styles.swatch, { backgroundColor: /^#[0-9a-fA-F]{6}$/.test(lightPrimary) ? lightPrimary : colors.border, borderColor: colors.border }]} />
          </View>
        </View>
        {Platform.OS === 'web' ? (
          <View style={styles.actions}>
            <Button label={t('admin.appearance.uploadLogo')} size="sm" variant="secondary" loading={busy === 'asset-logo'} disabled={busy !== null} onPress={() => uploadAsset('logo')} />
            <Button label={t('admin.appearance.uploadFavicon')} size="sm" variant="secondary" loading={busy === 'asset-favicon'} disabled={busy !== null} onPress={() => uploadAsset('favicon')} />
            <Button label={t('admin.appearance.uploadBackground')} size="sm" variant="secondary" loading={busy === 'asset-background'} disabled={busy !== null} onPress={() => uploadAsset('background')} />
          </View>
        ) : null}
        <TextField
          label={t('admin.appearance.overrideJson')}
          value={overrideText}
          onChangeText={setOverrideText}
          multiline
          autoCapitalize="none"
          containerStyle={{ minHeight: 90 }}
        />
        <View style={styles.actions}>
          <Button testID="admin-appearance-save" label={t('common.save')} size="sm" loading={busy === 'save'} disabled={busy !== null} onPress={save} />
          <Button testID="admin-appearance-reset" label={t('admin.appearance.reset')} size="sm" variant="secondary" loading={busy === 'reset'} disabled={busy !== null} onPress={reset} />
        </View>
        <Text variant="caption" color="textMuted">
          {t('admin.appearance.currentLanguage', { language })}
        </Text>
      </Panel>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 14, paddingBottom: 30, width: '100%', maxWidth: 1180, alignSelf: 'center' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  colorsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  colorField: { flexGrow: 1, flexBasis: 180, flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  swatch: { width: 40, height: 40, borderRadius: 10, borderWidth: 1 },
});
