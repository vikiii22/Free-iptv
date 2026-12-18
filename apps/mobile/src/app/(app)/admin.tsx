import React from 'react';
import { PlaceholderScreen } from '@/features/home/PlaceholderScreen';

export default function AdminRoute(): React.JSX.Element {
  return (
    <PlaceholderScreen
      icon="shield-checkmark-outline"
      titleKey="nav.admin"
      messageKey="placeholder.phase5"
      phase={5}
      testID="admin-placeholder"
    />
  );
}
