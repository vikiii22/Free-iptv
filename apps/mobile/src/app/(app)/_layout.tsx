import { Redirect, Slot } from 'expo-router';
import React from 'react';
import { useAuth } from '@/auth/AuthProvider';
import { LoadingScreen } from '@/components/ui/LoadingScreen';

export default function AppLayout(): React.JSX.Element {
  const { status } = useAuth();
  if (status === 'loading') return <LoadingScreen />;
  if (status === 'guest') return <Redirect href="/(auth)/login" />;
  return <Slot />;
}
