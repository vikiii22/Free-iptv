import React from 'react';
import { PlaceholderScreen } from '@/features/home/PlaceholderScreen';

export default function GuideRoute(): React.JSX.Element {
  return (
    <PlaceholderScreen
      icon="calendar-outline"
      titleKey="nav.guide"
      messageKey="placeholder.phase3"
      phase={3}
      testID="guide-placeholder"
    />
  );
}
