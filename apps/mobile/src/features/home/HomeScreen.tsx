import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import React from 'react';
import { Platform, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useAuth } from '@/auth/AuthProvider';
import { JosetevMark } from '@/components/brand/JosetevMark';
import type { IoniconName } from '@/components/layout/navItems';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Text } from '@/components/ui/Text';
import { useI18n } from '@/i18n';
import { useTheme } from '@/theme/ThemeProvider';
import { withAlpha } from '@/theme/color';

interface Teaser {
  key: string;
  icon: IoniconName;
  titleKey: string;
  messageKey: string;
  phase: number;
  href: string;
}

const TEASERS: Teaser[] = [
  {
    key: 'live',
    icon: 'tv-outline',
    titleKey: 'nav.live',
    messageKey: 'home.liveTeaser',
    phase: 2,
    href: '/live',
  },
  {
    key: 'guide',
    icon: 'calendar-outline',
    titleKey: 'nav.guide',
    messageKey: 'home.guideTeaser',
    phase: 3,
    href: '/guide',
  },
  {
    key: 'vod',
    icon: 'film-outline',
    titleKey: 'nav.vod',
    messageKey: 'home.vodTeaser',
    phase: 4,
    href: '/vod',
  },
  {
    key: 'my-list',
    icon: 'bookmark-outline',
    titleKey: 'nav.myList',
    messageKey: 'home.myListTeaser',
    phase: 4,
    href: '/my-list',
  },
];

export function HomeScreen(): React.JSX.Element {
  const { user } = useAuth();
  const { theme, colors, radii } = useTheme();
  const { t, language } = useI18n();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const isCompact = width < 640;
  const columns = width >= 1180 ? 4 : width >= 760 ? 2 : 1;
  const padding = isCompact ? 16 : 28;

  return (
    <ScrollView
      testID="home-screen"
      style={{ flex: 1, backgroundColor: colors.bg }}
      contentContainerStyle={styles.scroll}
      showsVerticalScrollIndicator={false}
    >
      <View style={[styles.container, { padding, gap: isCompact ? 18 : 26 }]}>
        <View style={[styles.greetingRow, isCompact && styles.greetingColumn]}>
          <View style={styles.greetingText}>
            <Text variant="h1" testID="home-greeting">
              {t('home.welcome', { name: user?.username ?? '' })}
            </Text>
            <Text variant="body" color="textMuted">
              {t('home.subtitle')}
            </Text>
          </View>
          <Button
            testID="home-cta-live"
            label={t('home.ctaWatch')}
            icon="play"
            onPress={() => router.push('/live' as never)}
          />
        </View>

        <View
          style={[
            styles.hero,
            { borderColor: colors.border, borderRadius: radii.xl, backgroundColor: colors.surface },
          ]}
        >
          <LinearGradient
            colors={[withAlpha(colors.primary, 0.78), colors.surface2, colors.surface]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={[StyleSheet.absoluteFill, { borderRadius: radii.xl }]}
          />
          {!isCompact ? (
            <View style={styles.heroMark} pointerEvents="none">
              <JosetevMark size={300} />
            </View>
          ) : null}
          <View style={[styles.heroContent, { padding: isCompact ? 20 : 34 }]}>
            <Text variant="label" style={{ color: colors.accent, letterSpacing: 1.4, textTransform: 'uppercase' }}>
              {t('auth.login.brandKicker')}
            </Text>
            <Text variant="display" style={[styles.heroTitle, isCompact && styles.heroTitleCompact]}>
              {theme.login.title[language]}
            </Text>
            <Text variant="body" style={styles.heroTagline}>
              {theme.login.tagline[language]}
            </Text>
            <View style={styles.heroActions}>
              <Button
                testID="hero-watch-live"
                label={t('home.ctaWatch')}
                icon="play"
                onPress={() => router.push('/live' as never)}
              />
              <Button
                label={t('home.ctaExplore')}
                icon="film-outline"
                variant="secondary"
                onPress={() => router.push('/vod' as never)}
              />
            </View>
          </View>
        </View>

        <View style={styles.sectionHeader}>
          <View style={styles.sectionTitleRow}>
            <View style={[styles.sectionAccent, { backgroundColor: colors.accent, borderRadius: radii.pill }]} />
            <Text variant="h2">{t('home.sectionSoon')}</Text>
          </View>
          <Text variant="body" color="textMuted">
            {t('home.nextUp')}
          </Text>
        </View>

        <View style={styles.grid}>
          {TEASERS.map((teaser) => (
            <View
              key={teaser.key}
              style={[
                styles.gridItem,
                {
                  flexBasis: columns === 1 ? '100%' : columns === 2 ? '47%' : '22%',
                  minWidth: columns === 1 ? 0 : 240,
                },
              ]}
            >
              <Card style={styles.teaser}>
                <View style={styles.teaserTop}>
                  <View
                    style={[
                      styles.teaserIcon,
                      { backgroundColor: withAlpha(colors.primary, 0.16), borderRadius: radii.md },
                    ]}
                  >
                    <Ionicons name={teaser.icon} size={24} color={colors.primaryText} />
                  </View>
                  <View
                    style={[
                      styles.phaseBadge,
                      {
                        backgroundColor: withAlpha(colors.accent, 0.13),
                        borderColor: withAlpha(colors.accent, 0.38),
                        borderRadius: radii.pill,
                      },
                    ]}
                  >
                    <Text variant="caption" style={{ color: colors.accent }}>
                      {t('home.phaseBadge', { phase: teaser.phase })}
                    </Text>
                  </View>
                </View>
                <Text variant="h3">{t(teaser.titleKey)}</Text>
                <Text variant="body" color="textMuted" style={styles.teaserText}>
                  {t(teaser.messageKey)}
                </Text>
                <Button
                  testID={`teaser-${teaser.key}`}
                  label={t('home.preview')}
                  variant="ghost"
                  size="sm"
                  icon="arrow-forward-outline"
                  onPress={() => router.push(teaser.href as never)}
                />
              </Card>
            </View>
          ))}
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flexGrow: 1, alignItems: 'center' },
  container: { width: '100%', maxWidth: 1280, alignSelf: 'center' },
  greetingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 16,
    flexWrap: 'wrap',
  },
  greetingColumn: { alignItems: 'flex-start' },
  greetingText: { gap: 4, flexShrink: 1, minWidth: 240 },
  hero: { overflow: 'hidden', borderWidth: 1, minHeight: 250, justifyContent: 'center' },
  heroMark: { position: 'absolute', right: Platform.OS === 'web' ? 24 : -40, top: 10, opacity: 0.28 },
  heroContent: { gap: 12, maxWidth: 640 },
  heroTitle: { color: '#FFFFFF' },
  heroTitleCompact: { fontSize: 32, lineHeight: 38 },
  heroTagline: { color: '#E4E9FB', fontSize: 17, lineHeight: 25 },
  heroActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 6 },
  sectionHeader: { gap: 2 },
  sectionTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  sectionAccent: { width: 6, height: 24 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 16 },
  gridItem: { flexGrow: 1 },
  teaser: { gap: 10, minHeight: 200 },
  teaserTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  teaserIcon: { width: 46, height: 46, alignItems: 'center', justifyContent: 'center' },
  phaseBadge: { paddingHorizontal: 10, paddingVertical: 3, borderWidth: 1 },
  teaserText: { flexGrow: 1 },
});
