import React from 'react';
import { PlaceholderScreen } from '@/features/home/PlaceholderScreen';

export default function MyListRoute(): React.JSX.Element {
  return (
    <PlaceholderScreen
      icon="bookmark-outline"
      titleKey="nav.myList"
      messageKey="placeholder.myList"
      testID="my-list-placeholder"
    />
  );
}
