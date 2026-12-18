import { Redirect, Slot, usePathname } from 'expo-router';
import React from 'react';
import { useAuth } from '@/auth/AuthProvider';
import { AppShell } from '@/components/layout/AppShell';
import { LoadingScreen } from '@/components/ui/LoadingScreen';

export default function AppLayout(): React.JSX.Element {
  const { status, user } = useAuth();
  const pathname = usePathname();

  if (status === 'loading') return <LoadingScreen />;
  if (status === 'guest') return <Redirect href="/(auth)/login" />;
  if (user?.mustChangePassword && pathname !== '/settings') {
    return <Redirect href="/(app)/settings" />;
  }

  return (
    <AppShell>
      <Slot />
    </AppShell>
  );
}
