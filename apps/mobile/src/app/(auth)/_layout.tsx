import { Redirect, Stack } from 'expo-router';
import React from 'react';
import { useAuth } from '@/auth/AuthProvider';
import { LoadingScreen } from '@/components/ui/LoadingScreen';

export default function AuthLayout(): React.JSX.Element {
  const { status } = useAuth();
  if (status === 'loading') return <LoadingScreen />;
  if (status === 'authenticated') return <Redirect href="/(app)" />;
  return <Stack screenOptions={{ headerShown: false, animation: 'fade' }} />;
}
