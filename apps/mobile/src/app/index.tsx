import { Redirect } from 'expo-router';
import React from 'react';
import { useAuth } from '@/auth/AuthProvider';
import { LoadingScreen } from '@/components/ui/LoadingScreen';

export default function Index(): React.JSX.Element {
  const { status } = useAuth();
  if (status === 'loading') return <LoadingScreen />;
  return <Redirect href={status === 'authenticated' ? '/(app)' : '/(auth)/login'} />;
}
