import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type PropsWithChildren,
} from 'react';
import { Platform } from 'react-native';
import {
  apiFetch,
  configureApiClient,
  refreshSession,
  setAccessToken,
} from '@/api/client';
import {
  getOrCreateDeviceInfo,
  getRefreshToken,
  setCsrfToken,
  setRefreshToken,
} from '@/api/tokenStore';
import type {
  ChangePasswordRequest,
  LoginResponseDto,
  LogoutAllResponseDto,
  PublicUserDto,
  RegisterRequest,
  RegisterResponseDto,
  SessionDto,
  SessionListDto,
  UpdateMeRequest,
} from '@/api/types';

export type AuthStatus = 'loading' | 'authenticated' | 'guest';

export interface LoginInput {
  identifier: string;
  password: string;
  rememberMe?: boolean;
}

interface AuthContextValue {
  status: AuthStatus;
  user: PublicUserDto | null;
  isImpersonating: boolean;
  login: (input: LoginInput) => Promise<void>;
  register: (input: RegisterRequest) => Promise<RegisterResponseDto>;
  logout: () => Promise<void>;
  logoutAll: () => Promise<LogoutAllResponseDto>;
  refreshMe: () => Promise<void>;
  updateProfile: (patch: UpdateMeRequest) => Promise<PublicUserDto>;
  changePassword: (input: ChangePasswordRequest) => Promise<void>;
  sessions: SessionDto[];
  sessionsLoading: boolean;
  loadSessions: () => Promise<void>;
  revokeSession: (sessionId: string) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);
const isWeb = Platform.OS === 'web';

export function AuthProvider({ children }: PropsWithChildren): React.JSX.Element {
  const [status, setStatus] = useState<AuthStatus>('loading');
  const [user, setUser] = useState<PublicUserDto | null>(null);
  const [sessions, setSessions] = useState<SessionDto[]>([]);
  const [sessionsLoading, setSessionsLoading] = useState(false);

  useEffect(() => {
    configureApiClient({
      onSessionRefreshed: (data: LoginResponseDto) => {
        setAccessToken(data.accessToken);
        setUser(data.user);
        setStatus('authenticated');
      },
      onAuthExpired: () => {
        setAccessToken(null);
        setUser(null);
        setSessions([]);
        setStatus('guest');
      },
    });

    let cancelled = false;
    (async () => {
      const restored = await refreshSession();
      if (cancelled) return;
      if (restored) {
        setUser(restored.user);
        setStatus('authenticated');
      } else {
        setAccessToken(null);
        setStatus('guest');
      }
    })().catch(() => {
      if (!cancelled) setStatus('guest');
    });

    return () => {
      cancelled = true;
    };
  }, []);

  const login = useCallback(async (input: LoginInput) => {
    const device = await getOrCreateDeviceInfo();
    const data = await apiFetch<LoginResponseDto>('/auth/login', {
      method: 'POST',
      auth: false,
      body: {
        identifier: input.identifier.trim(),
        password: input.password,
        rememberMe: Boolean(input.rememberMe),
        device: { id: device.id, name: device.name, type: device.type },
      },
    });
    setAccessToken(data.accessToken);
    if (isWeb) {
      if (data.csrfToken) setCsrfToken(data.csrfToken);
    } else {
      await setRefreshToken(data.refreshToken ?? null, Boolean(input.rememberMe));
    }
    setUser(data.user);
    setStatus('authenticated');
  }, []);

  const register = useCallback(async (input: RegisterRequest): Promise<RegisterResponseDto> => {
    return apiFetch<RegisterResponseDto>('/auth/register', {
      method: 'POST',
      auth: false,
      body: input,
    });
  }, []);

  const clearLocalSession = useCallback(async () => {
    setAccessToken(null);
    await setRefreshToken(null).catch(() => undefined);
    if (isWeb) setCsrfToken(null);
    setUser(null);
    setSessions([]);
    setStatus('guest');
  }, []);

  const logout = useCallback(async () => {
    try {
      if (isWeb) {
        await apiFetch('/auth/logout', { method: 'POST', auth: false, body: {} });
      } else {
        const refreshToken = await getRefreshToken();
        await apiFetch('/auth/logout', {
          method: 'POST',
          auth: false,
          body: refreshToken ? { refreshToken } : {},
        });
      }
    } catch {
      // Aunque falle la red, cerramos la sesión local.
    }
    await clearLocalSession();
  }, [clearLocalSession]);

  const logoutAll = useCallback(async (): Promise<LogoutAllResponseDto> => {
    const result = await apiFetch<LogoutAllResponseDto>('/auth/logout-all', {
      method: 'POST',
      body: {},
    });
    await clearLocalSession();
    return result;
  }, [clearLocalSession]);

  const refreshMe = useCallback(async () => {
    const data = await apiFetch<PublicUserDto>('/auth/me');
    setUser(data);
  }, []);

  const updateProfile = useCallback(async (patch: UpdateMeRequest): Promise<PublicUserDto> => {
    const data = await apiFetch<PublicUserDto>('/auth/me', { method: 'PATCH', body: patch });
    setUser(data);
    return data;
  }, []);

  const loadSessions = useCallback(async () => {
    setSessionsLoading(true);
    try {
      const data = await apiFetch<SessionListDto>('/auth/sessions');
      setSessions(data.items);
    } finally {
      setSessionsLoading(false);
    }
  }, []);

  const changePassword = useCallback(
    async (input: ChangePasswordRequest) => {
      await apiFetch('/auth/change-password', { method: 'POST', body: input });
      await loadSessions().catch(() => undefined);
    },
    [loadSessions],
  );

  const revokeSession = useCallback(
    async (sessionId: string) => {
      await apiFetch(`/auth/sessions/${encodeURIComponent(sessionId)}`, { method: 'DELETE' });
      await loadSessions();
    },
    [loadSessions],
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      user,
      isImpersonating: false,
      login,
      register,
      logout,
      logoutAll,
      refreshMe,
      updateProfile,
      changePassword,
      sessions,
      sessionsLoading,
      loadSessions,
      revokeSession,
    }),
    [
      status,
      user,
      login,
      register,
      logout,
      logoutAll,
      refreshMe,
      updateProfile,
      changePassword,
      sessions,
      sessionsLoading,
      loadSessions,
      revokeSession,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth debe usarse dentro de AuthProvider');
  return context;
}
