'use client';

import { LAUNCHER_MODULES, type LauncherModuleDefinition } from '@orgflow/shared';
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { friendlyResponseError, friendlyThrownError } from './errors';

export const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1';
const DEV_AUTH_BYPASS = process.env.NEXT_PUBLIC_DEV_AUTH_BYPASS === 'true';

export interface SessionUser {
  id: string;
  email: string;
  fullName: string;
  departmentId: string;
  departmentCode: string;
  primaryRoleCode: string;
  totpEnabled: boolean;
  grants: Record<string, string>;
}

interface AuthContextValue {
  user: SessionUser | null;
  accessToken: string | null;
  mustEnroll2fa: boolean;
  isLoading: boolean;
  setAuthSession: (token: string | null, user: SessionUser, mustEnroll2fa?: boolean) => void;
  clearAuthSession: () => void;
  apiFetch: <T = unknown>(path: string, init?: RequestInit) => Promise<T>;
  logout: () => Promise<void>;
  logoutEverywhere: () => Promise<void>;
  getVisibleModules: (featureFlags?: Array<{ key: string; enabled: boolean }>) => LauncherModuleDefinition[];
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [mustEnroll2fa, setMustEnroll2fa] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const tokenRef = useRef<string | null>(null);

  const setAuthSession = useCallback(
    (token: string | null, nextUser: SessionUser, enroll = false) => {
      tokenRef.current = token;
      setAccessToken(token);
      setUser(nextUser);
      setMustEnroll2fa(enroll);
    },
    [],
  );

  const clearAuthSession = useCallback(() => {
    tokenRef.current = null;
    setAccessToken(null);
    setUser(null);
    setMustEnroll2fa(false);
  }, []);

  const refreshAccessToken = useCallback(async (): Promise<string | null> => {
    try {
      if (DEV_AUTH_BYPASS) {
        const res = await fetch(`${API_BASE}/auth/dev-session`, {
          credentials: 'include',
        });
        if (!res.ok) {
          clearAuthSession();
          return null;
        }
        const data = (await res.json()) as { user: SessionUser };
        setAuthSession(null, data.user, false);
        return null;
      }

      const res = await fetch(`${API_BASE}/auth/refresh`, {
        method: 'POST',
        credentials: 'include',
      });
      if (!res.ok) {
        clearAuthSession();
        return null;
      }
      const data = await res.json();
      setAuthSession(data.accessToken, data.user, Boolean(data.mustEnroll2fa));
      return data.accessToken as string;
    } catch {
      clearAuthSession();
      return null;
    }
  }, [clearAuthSession, setAuthSession]);

  useEffect(() => {
    let mounted = true;
    // Session restoration changes React state after its network request resolves.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    refreshAccessToken().finally(() => {
      if (mounted) setIsLoading(false);
    });
    return () => {
      mounted = false;
    };
  }, [refreshAccessToken]);

  const apiFetch = useCallback(
    async <T = unknown>(path: string, init: RequestInit = {}): Promise<T> => {
      const makeRequest = async (token: string | null) => {
        try {
          return await fetch(`${API_BASE}${path}`, {
            ...init,
            credentials: 'include',
            headers: {
              'Content-Type': 'application/json',
              ...(token ? { Authorization: `Bearer ${token}` } : {}),
              ...(init.headers ?? {}),
            },
          });
        } catch (error) {
          throw new Error(friendlyThrownError(error));
        }
      };

      let res = await makeRequest(tokenRef.current);
      if (res.status === 401 && path !== '/auth/login' && path !== '/auth/refresh') {
        const refreshed = await refreshAccessToken();
        if (refreshed) {
          res = await makeRequest(refreshed);
        }
      }

      if (!res.ok) {
        throw new Error(await friendlyResponseError(res));
      }

      if (res.status === 204) return undefined as T;
      return res.json() as Promise<T>;
    },
    [refreshAccessToken],
  );

  const logout = useCallback(async () => {
    if (DEV_AUTH_BYPASS) return;
    try {
      await apiFetch('/auth/logout', { method: 'POST' });
    } catch {
      // ignore if already expired
    }
    clearAuthSession();
  }, [apiFetch, clearAuthSession]);

  const logoutEverywhere = useCallback(async () => {
    if (DEV_AUTH_BYPASS) return;
    await apiFetch('/auth/logout-all', { method: 'POST' });
    clearAuthSession();
  }, [apiFetch, clearAuthSession]);

  const getVisibleModules = useCallback(
    (featureFlags?: Array<{ key: string; enabled: boolean }>) => {
      if (!user) return [];
      const flagMap = new Map(featureFlags?.map((f) => [f.key, f.enabled]) ?? []);
      return LAUNCHER_MODULES.filter((mod) => {
        if (mod.featureFlagKey && flagMap.has(mod.featureFlagKey)) {
          if (!flagMap.get(mod.featureFlagKey)) return false;
        }
        if (mod.requiredRoleCodes && !mod.requiredRoleCodes.includes(user.primaryRoleCode)) {
          return false;
        }
        return mod.requiredPermissions.some((perm) => Boolean(user.grants[perm]));
      });
    },
    [user],
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        accessToken,
        mustEnroll2fa,
        isLoading,
        setAuthSession,
        clearAuthSession,
        apiFetch,
        logout,
        logoutEverywhere,
        getVisibleModules,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
