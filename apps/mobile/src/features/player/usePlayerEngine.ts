import { Platform } from 'react-native';
import { useAuth } from '@/auth/AuthProvider';
import {
  isVlcAvailable,
  normalizePlayerEngine,
  type PlayerEngineMode,
} from './playerEngine';

export function usePlayerEngineMode(): {
  mode: PlayerEngineMode;
  vlcAvailable: boolean;
} {
  const { user } = useAuth();
  return {
    mode: normalizePlayerEngine(user?.playerSettings?.playerEngine),
    vlcAvailable: isVlcAvailable(Platform.OS),
  };
}
