import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api, ApiError, type StaffRole, type StaffUser } from '../lib/api';

type AuthState = {
  staff: StaffUser | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<StaffUser>;
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
};

const AuthContext = createContext<AuthState | null>(null);

/** Where each role lands after signing in. */
export const HOME_BY_ROLE: Record<StaffRole, string> = {
  ADMIN: '/admin',
  RECEPTIONIST: '/reception',
  CHEF: '/kitchen',
  HELPER: '/helper',
};

export function AuthProvider({ children }: { children: ReactNode }) {
  const [staff, setStaff] = useState<StaffUser | null>(null);
  const [loading, setLoading] = useState(true);

  /**
   * The session lives in an httpOnly cookie, so the only way to know who is
   * signed in is to ask the server. Nothing is kept in localStorage.
   */
  const refresh = useCallback(async () => {
    try {
      const data = await api.me();
      setStaff(data.staff);
    } catch (error) {
      if (!(error instanceof ApiError) || error.status !== 401) {
        console.error('Session check failed', error);
      }
      setStaff(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  // Any staff API call that answers 401 means the session is gone: drop the
  // user back to the login screen rather than leaving broken buttons behind.
  useEffect(() => {
    const onExpired = () => setStaff(null);
    window.addEventListener('rf:session-expired', onExpired);
    return () => window.removeEventListener('rf:session-expired', onExpired);
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    const data = await api.login(email, password);
    setStaff(data.staff);
    return data.staff;
  }, []);

  const logout = useCallback(async () => {
    try {
      await api.logout();
    } finally {
      setStaff(null);
    }
  }, []);

  const value = useMemo<AuthState>(
    () => ({ staff, loading, login, logout, refresh }),
    [staff, loading, login, logout, refresh],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside <AuthProvider>');
  return context;
}
