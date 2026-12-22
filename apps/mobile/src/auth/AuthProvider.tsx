import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type PropsWithChildren,
} from 'react';
import { AppState, Platform } from 'react-native';
import {
  apiFetch,
  configureApiClient,
  refreshSession,
  setAccessToken,
} from '@/api/client';
import {
  getAdminRefreshToken,
  getOrCreateDeviceInfo,
  getRefreshToken,
  setAdminRefreshToken,
  setCsrfToken,
  setRefreshToken,
  setRememberedIdentifier,
  setRememberedPassword,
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
  impersonatedBy: string | null;
  login: (input: LoginInput) => Promise<void>;
  startImpersonation: (userId: string) => Promise<void>;
  stopImpersonation: () => Promise<void>;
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
  const [impersonatedBy, setImpersonatedBy] = useState<string | null>(null);

  useEffect(() => {
    configureApiClient({
      onSessionRefreshed: (data: LoginResponseDto) => {
        setAccessToken(data.accessToken);
        setUser(data.user);
        setImpersonatedBy(data.impersonatedBy ?? null);
        setStatus('authenticated');
      },
      onAuthExpired: () => {
        setAccessToken(null);
        void setRefreshToken(null).catch(() => undefined);
        if (isWeb) setCsrfToken(null);
        void setAdminRefreshToken(null).catch(() => undefined);
        setUser(null);
        setSessions([]);
        setImpersonatedBy(null);
        setStatus('guest');
      },
    });

    let cancelled = false;
    (async () => {
      const restored = await refreshSession();
      if (cancelled) return;
      if (restored) {
        setUser(restored.user);
        setImpersonatedBy(restored.impersonatedBy ?? null);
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

  // Sesión única: si otra sesión sustituye a esta, la API responderá 401 y el cliente
  // cerrará la sesión local. Se comprueba periódicamente y al volver a primer plano.
  useEffect(() => {
    if (status !== 'authenticated') return undefined;
    let cancelled = false;
    const verifySession = async (): Promise<void> => {
      try {
        const data = await apiFetch<PublicUserDto>('/auth/me');
        if (cancelled) return;
        setUser((current) =>
          current && JSON.stringify(current) === JSON.stringify(data) ? current : data,
        );
      } catch {
        // apiFetch ya dispara onAuthExpired cuando la sesión deja de ser válida.
      }
    };
    const timer = setInterval(() => {
      void verifySession();
    }, 20_000);
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void verifySession();
    });
    return () => {
      cancelled = true;
      clearInterval(timer);
      subscription.remove();
    };
  }, [status]);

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
    await setRememberedIdentifier(input.rememberMe ? input.identifier.trim() : null);
    await setRememberedPassword(input.rememberMe ? input.password : null);
    setUser(data.user);
    setImpersonatedBy(data.impersonatedBy ?? null);
    await setAdminRefreshToken(null).catch(() => undefined);
    setStatus('authenticated');
  }, []);

  const startImpersonation = useCallback(async (userId: string) => {
    if (isWeb) {
      const data = await apiFetch<LoginResponseDto>('/auth/impersonate', {
        method: 'POST',
        body: { userId },
      });
      setAccessToken(data.accessToken);
      if (data.csrfToken) setCsrfToken(data.csrfToken);
      setUser(data.user);
      setImpersonatedBy(data.impersonatedBy ?? null);
      setSessions([]);
      setStatus('authenticated');
      return;
    }
    const adminRefreshToken = await getAdminRefreshToken();
    const previousRefresh = await getRefreshToken();
    if (!adminRefreshToken && previousRefresh) {
      await setAdminRefreshToken(previousRefresh);
    }
    const data = await apiFetch<LoginResponseDto>('/auth/impersonate', {
      method: 'POST',
      body: { userId },
    });
    setAccessToken(data.accessToken);
    await setRefreshToken(data.refreshToken ?? null, true);
    setUser(data.user);
    setImpersonatedBy(data.impersonatedBy ?? null);
    setSessions([]);
    setStatus('authenticated');
  }, []);

  const stopImpersonation = useCallback(async () => {
    if (isWeb) {
      const data = await apiFetch<LoginResponseDto>('/auth/stop-impersonation', {
        method: 'POST',
        body: {},
      });
      setAccessToken(data.accessToken);
      if (data.csrfToken) setCsrfToken(data.csrfToken);
      setUser(data.user);
      setImpersonatedBy(data.impersonatedBy ?? null);
      setSessions([]);
      setStatus('authenticated');
      return;
    }
    const adminRefreshToken = await getAdminRefreshToken();
    const currentRefreshToken = await getRefreshToken();
    const data = await apiFetch<LoginResponseDto>('/auth/stop-impersonation', {
      method: 'POST',
      body: {
        ...(currentRefreshToken ? { refreshToken: currentRefreshToken } : {}),
        ...(adminRefreshToken ? { adminRefreshToken } : {}),
      },
    });
    setAccessToken(data.accessToken);
    await setRefreshToken(data.refreshToken ?? null, true);
    await setAdminRefreshToken(null);
    setUser(data.user);
    setImpersonatedBy(data.impersonatedBy ?? null);
    setSessions([]);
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
    setImpersonatedBy(null);
    await setAdminRefreshToken(null).catch(() => undefined);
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
      isImpersonating: Boolean(impersonatedBy),
      impersonatedBy,
      login,
      startImpersonation,
      stopImpersonation,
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
      impersonatedBy,
      login,
      startImpersonation,
      stopImpersonation,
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
