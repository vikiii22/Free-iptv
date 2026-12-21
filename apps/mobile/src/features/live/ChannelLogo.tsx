import { Image } from 'expo-image';
import React, { useEffect, useState } from 'react';
import { StyleSheet, Text as RNText, View } from 'react-native';
import { resolveMediaUrl } from '@/config';
import { useTheme } from '@/theme/ThemeProvider';
import { headingFont } from '@/theme/typography';
import { withAlpha } from '@/theme/color';

interface ChannelLogoProps {
  channel: { name: string; logo: string | null };
  size?: number;
}

export function ChannelLogo({ channel, size = 42 }: ChannelLogoProps): React.JSX.Element {
  const { colors, theme } = useTheme();
  const [failed, setFailed] = useState(false);
  const uri = resolveMediaUrl(channel.logo);

  useEffect(() => {
    setFailed(false);
  }, [uri]);

  if (uri && !failed) {
    return (
      <Image
        source={{ uri }}
        style={{
          width: size,
          height: size,
          borderRadius: size * 0.28,
          backgroundColor: colors.surface2,
        }}
        contentFit="contain"
        cachePolicy="memory-disk"
        recyclingKey={uri}
        transition={0}
        onError={() => setFailed(true)}
        accessibilityIgnoresInvertColors
        accessibilityLabel={channel.name}
      />
    );
  }

  const initials =
    channel.name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((word) => word.charAt(0).toUpperCase())
      .join('') || 'TV';

  return (
    <View
      accessibilityLabel={channel.name}
      style={[
        styles.fallback,
        {
          width: size,
          height: size,
          borderRadius: size * 0.28,
          backgroundColor: withAlpha(colors.primary, 0.26),
          borderColor: withAlpha(colors.primary, 0.5),
        },
      ]}
    >
      <RNText
        style={{
          color: colors.primaryText,
          fontFamily: headingFont(theme, 'bold'),
          fontSize: Math.max(11, Math.round(size * 0.34)),
        }}
      >
        {initials}
      </RNText>
    </View>
  );
}

const styles = StyleSheet.create({
  fallback: { alignItems: 'center', justifyContent: 'center', borderWidth: 1 },
});
