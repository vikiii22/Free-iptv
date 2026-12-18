import React from 'react';
import { PlaceholderScreen } from '@/features/home/PlaceholderScreen';

export default function LiveRoute(): React.JSX.Element {
  return (
    <PlaceholderScreen
      icon="tv-outline"
      titleKey="nav.live"
      messageKey="placeholder.phase2"
      phase={2}
      testID="live-placeholder"
    />
  );
}
