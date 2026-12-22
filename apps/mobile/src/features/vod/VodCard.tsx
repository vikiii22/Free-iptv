import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import React, { useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import type { VodCard as VodCardType } from '@/api/types';
import { Text } from '@/components/ui/Text';
import { resolveMediaUrl } from '@/config';
import { useI18n } from '@/i18n';
import { useTheme } from '@/theme/ThemeProvider';
import { withAlpha } from '@/theme/color';

interface VodCardProps {
  item: VodCardType;
  width: number;
  onOpen: () => void;
  onToggleFavorite?: () => void;
  favoriteBusy?: boolean;
  preferFocus?: boolean;
  testID?: string;
}

export function VodCard({
  item,
  width,
  onOpen,
  onToggleFavorite,
  favoriteBusy = false,
  preferFocus = false,
  testID,
}: VodCardProps): React.JSX.Element {
  const { colors, radii } = useTheme();
  const { t } = useI18n();
  const [imageFailed, setImageFailed] = useState(false);
  const [focused, setFocused] = useState(false);
  const uri = resolveMediaUrl(item.poster);
  const showImage = Boolean(uri) && !imageFailed;
  const posterHeight = Math.round(width * 1.45);
  const metaParts: string[] = [];
  if (item.year) metaParts.push(String(item.year));
  if (item.kind === 'series') metaParts.push(t('vod.seriesBadge'));
  else if (item.runtimeMinutes) metaParts.push(`${item.runtimeMinutes} min`);

  return (
    <View style={{ width }} testID={testID ?? `vod-card-${item.id}`}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={item.title}
        hasTVPreferredFocus={preferFocus}
        onPress={onOpen}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        style={({ pressed }) => [
          styles.posterWrap,
          {
            height: posterHeight,
            borderRadius: radii.md,
            borderColor: focused ? colors.focus : colors.border,
            borderWidth: focused ? 2 : 1,
            backgroundColor: colors.surface2,
            opacity: pressed ? 0.85 : 1,
          },
        ]}
      >
        {showImage ? (
          <Image
            source={{ uri: uri as string }}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            cachePolicy="disk"
            transition={180}
            onError={() => setImageFailed(true)}
            accessibilityIgnoresInvertColors
          />
        ) : (
          <View style={[StyleSheet.absoluteFill, styles.posterFallback, { backgroundColor: withAlpha(colors.primary, 0.22) }]}>
            <Ionicons name={item.kind === 'series' ? 'tv-outline' : 'film-outline'} size={28} color={colors.primaryText} />
            <Text variant="caption" color="primaryText" align="center" numberOfLines={2} style={styles.fallbackTitle}>
              {item.title}
            </Text>
          </View>
        )}

        {item.rank && item.rank <= 10 ? (
          <View style={[styles.rankBadge, { backgroundColor: withAlpha(colors.accent, 0.92), borderRadius: radii.sm }]}>
            <Text variant="bodyStrong" style={{ color: colors.onAccent, fontSize: 12 }}>
              #{item.rank}
            </Text>
          </View>
        ) : null}

        {item.effectiveAgeRating !== undefined ? (
          <View style={[styles.ageBadge, { backgroundColor: 'rgba(5, 8, 18, 0.78)', borderRadius: radii.sm }]}>
            <Text variant="caption" style={{ color: '#FFFFFF', fontSize: 10.5 }}>
              {item.ageRating === 0 ? 'TP' : `+${item.effectiveAgeRating}`}
            </Text>
          </View>
        ) : null}

        {item.progress && item.progress.positionSeconds > 0 ? (
          <View style={[styles.progressTrack, { backgroundColor: 'rgba(5, 8, 18, 0.72)' }]}>
            <View
              style={[
                styles.progressFill,
                { width: `${Math.min(100, Math.max(2, item.progress.percentage))}%`, backgroundColor: colors.accent },
              ]}
            />
          </View>
        ) : null}
      </Pressable>

      <Pressable accessibilityRole="button" focusable={!Platform.isTV} onPress={onOpen} style={{ marginTop: 7 }}>
        <Text variant="bodyStrong" numberOfLines={1} style={{ fontSize: 14 }}>
          {item.title}
        </Text>
        <Text variant="caption" color="textMuted" numberOfLines={1} style={{ fontSize: 11.5 }}>
          {metaParts.join(' · ')}
          {item.genres.length > 0 ? `${metaParts.length > 0 ? ' · ' : ''}${item.genres[0]}` : ''}
        </Text>
      </Pressable>

      <View style={styles.actions}>
        <Pressable
          testID={`vod-card-play-${item.id}`}
          accessibilityRole="button"
          accessibilityLabel={t('vod.watch')}
          focusable={!Platform.isTV}
          onPress={onOpen}
          style={({ pressed }) => [
            styles.actionButton,
            {
              backgroundColor: colors.primary,
              borderRadius: radii.pill,
              paddingHorizontal: 10,
              opacity: pressed ? 0.85 : 1,
            },
          ]}
        >
          <Ionicons name="play" size={13} color={colors.onPrimary} />
          <Text variant="caption" style={{ color: colors.onPrimary, fontWeight: '700' }}>
            {item.progress && item.progress.positionSeconds > 0 ? t('vod.continue') : t('vod.watch')}
          </Text>
        </Pressable>
        {onToggleFavorite ? (
          <Pressable
            testID={`vod-card-favorite-${item.id}`}
            accessibilityRole="button"
            accessibilityLabel={item.isFavorite ? t('vod.favoriteRemove') : t('vod.favoriteAdd')}
            accessibilityState={{ selected: item.isFavorite, disabled: favoriteBusy }}
            disabled={favoriteBusy}
            focusable={!Platform.isTV}
            onPress={onToggleFavorite}
            style={({ pressed }) => [
              styles.iconButton,
              {
                borderColor: colors.border,
                backgroundColor: colors.surface,
                borderRadius: radii.pill,
                opacity: pressed || favoriteBusy ? 0.7 : 1,
              },
            ]}
          >
            <Ionicons
              name={item.isFavorite ? 'bookmark' : 'bookmark-outline'}
              size={15}
              color={item.isFavorite ? colors.accent : colors.text}
            />
          </Pressable>
        ) : null}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('vod.info')}
          focusable={!Platform.isTV}
          onPress={onOpen}
          style={({ pressed }) => [
            styles.iconButton,
            {
              borderColor: colors.border,
              backgroundColor: colors.surface,
              borderRadius: radii.pill,
              opacity: pressed ? 0.7 : 1,
            },
          ]}
        >
          <Ionicons name="information-circle-outline" size={16} color={colors.text} />
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  posterWrap: {
    width: '100%',
    overflow: 'hidden',
    borderWidth: 1,
    position: 'relative',
  },
  posterFallback: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    padding: 10,
  },
  fallbackTitle: { fontWeight: '700' },
  rankBadge: {
    position: 'absolute',
    top: 8,
    left: 8,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  ageBadge: {
    position: 'absolute',
    top: 8,
    right: 8,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  progressTrack: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 5,
  },
  progressFill: { height: 5 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 8 },
  actionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    height: 32,
  },
  iconButton: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
});
