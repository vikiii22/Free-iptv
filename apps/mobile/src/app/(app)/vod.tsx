import React from 'react';
import { PlaceholderScreen } from '@/features/home/PlaceholderScreen';

export default function VodRoute(): React.JSX.Element {
  return (
    <PlaceholderScreen
      icon="film-outline"
      titleKey="nav.vod"
      messageKey="placeholder.phase4"
      phase={4}
      testID="vod-placeholder"
    />
  );
}
