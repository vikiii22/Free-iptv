import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import React, { useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import type { AddonCatalogItem } from '@/api/addons';
import { Text } from '@/components/ui/Text';
import { resolveMediaUrl } from '@/config';
import { useI18n } from '@/i18n';
import { useTheme } from '@/theme/ThemeProvider';
import { withAlpha } from '@/theme/color';

interface AddonVodCardProps {
  item: AddonCatalogItem;
  width: number;
  onOpen: () => void;
  preferFocus?: boolean;
  isFavorite?: boolean;
  onToggleFavorite?: () => void;
  favoriteBusy?: boolean;
}

export function AddonVodCard({
  item,
  width,
  onOpen,
  preferFocus = false,
  isFavorite = false,
  onToggleFavorite,
  favoriteBusy = false,
}: AddonVodCardProps): React.JSX.Element {
  const { colors, radii } = useTheme();
  const { t } = useI18n();
  const [imageFailed, setImageFailed] = useState(false);
  const [focused, setFocused] = useState(false);
  const uri = resolveMediaUrl(item.poster);
  const showImage = Boolean(uri) && !imageFailed;
  const posterHeight = Math.round(width * 1.45);
  const metaParts = [item.releaseInfo, item.genres?.[0]].filter((value): value is string => Boolean(value));

  return (
    <View style={{ width }} testID={`vod-addon-card-${item.addonId}-${item.id}`}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={item.name}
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
            <Ionicons name={item.type === 'series' ? 'tv-outline' : 'film-outline'} size={28} color={colors.primaryText} />
            <Text variant="caption" color="primaryText" align="center" numberOfLines={2} style={styles.fallbackTitle}>
              {item.name}
            </Text>
          </View>
        )}
      </Pressable>

      <Pressable accessibilityRole="button" focusable={!Platform.isTV} onPress={onOpen} style={{ marginTop: 7 }}>
        <Text variant="bodyStrong" numberOfLines={1} style={{ fontSize: 14 }}>
          {item.name}
        </Text>
        <Text variant="caption" color="textMuted" numberOfLines={1} style={{ fontSize: 11.5 }}>
          {item.addonName}
          {metaParts.length > 0 ? ` · ${metaParts.join(' · ')}` : ''}
        </Text>
      </Pressable>

      <View style={styles.actions}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('vod.info')}
          focusable={!Platform.isTV}
          onPress={onOpen}
          style={({ pressed }) => [
            styles.actionButton,
            {
              backgroundColor: colors.primary,
              borderRadius: radii.pill,
              opacity: pressed ? 0.85 : 1,
            },
          ]}
        >
          <Ionicons name="information-circle-outline" size={14} color={colors.onPrimary} />
          <Text variant="caption" style={{ color: colors.onPrimary, fontWeight: '700' }}>
            {t('vod.info')}
          </Text>
        </Pressable>
        {onToggleFavorite ? (
          <Pressable
            testID={`vod-addon-favorite-${item.addonId}-${item.id}`}
            accessibilityRole="button"
            accessibilityLabel={isFavorite ? t('vod.favoriteRemove') : t('vod.favoriteAdd')}
            accessibilityState={{ selected: isFavorite, disabled: favoriteBusy }}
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
              name={isFavorite ? 'bookmark' : 'bookmark-outline'}
              size={15}
              color={isFavorite ? colors.accent : colors.text}
            />
          </Pressable>
        ) : null}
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
  actions: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 8 },
  actionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  iconButton: {
    width: 30,
    height: 30,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
});
