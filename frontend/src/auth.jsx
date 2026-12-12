import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { api, clearSession, loadSession, saveSession, token } from './api.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [session, setSession] = useState(() => loadSession());

  const login = useCallback(async (loginValue, password) => {
    const data = await api('/auth/login', {
      method: 'POST',
      anonymous: true,
      body: { login: loginValue, password },
    });
    saveSession(data);
    setSession(data);
    return data;
  }, []);

  const register = useCallback(async (payload) => {
    const data = await api('/auth/register', {
      method: 'POST',
      anonymous: true,
      body: payload,
    });
    if (data.warning) sessionStorage.setItem('mis:flash', data.warning);
    saveSession(data);
    setSession(data);
    return data;
  }, []);

  const changePassword = useCallback(async (currentPassword, newPassword) => {
    const data = await api('/auth/password', {
      method: 'POST',
      body: { currentPassword, newPassword },
    });
    saveSession(data);
    setSession(data);
    return data;
  }, []);

  const logout = useCallback(async () => {
    const current = token();
    if (current) {
      try {
        await fetch('/api/auth/logout', {
          method: 'POST',
          headers: { Authorization: `Bearer ${current}` },
        });
      } catch {
      }
    }
    clearSession();
    setSession(null);
  }, []);

  const refreshUser = useCallback(async () => {
    const user = await api('/auth/me');
    setSession((current) => {
      if (!current) return current;
      const next = { ...current, user };
      saveSession(next);
      return next;
    });
    return user;
  }, []);

  const value = useMemo(
    () => ({ session, user: session?.user || null, login, register, changePassword, logout, refreshUser }),
    [session, login, register, changePassword, logout, refreshUser],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider');
  return context;
}
