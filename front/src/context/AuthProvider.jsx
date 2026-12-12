import { useCallback, useEffect, useMemo, useState } from 'react';
import { AuthContext } from './authContext.js';
import { api, clearLocalSession } from '../api/client.js';

const USER_KEY = 'money-user';

function readUser() {
  try {
    return JSON.parse(localStorage.getItem(USER_KEY) || 'null');
  } catch {
    return null;
  }
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(readUser);
  const [isReady, setIsReady] = useState(false);

  const persist = useCallback((nextUser) => {
    localStorage.removeItem('money-token');
    if (nextUser) {
      localStorage.setItem(USER_KEY, JSON.stringify(nextUser));
    } else {
      clearLocalSession();
    }
    setUser(nextUser || null);
  }, []);

  useEffect(() => {
    let active = true;
    api.get('/auth/me')
      .then((currentUser) => {
        if (active) persist(currentUser);
      })
      .catch(() => {
        if (active) persist(null);
      })
      .finally(() => {
        if (active) setIsReady(true);
      });
    return () => {
      active = false;
    };
  }, [persist]);

  const login = useCallback(async (email, password) => {
    const data = await api.post('/auth/login', { email, password });
    if (data.requires2fa) {
      persist(null);
      return { requires2fa: true };
    }
    persist(data.user);
    return { requires2fa: false, user: data.user };
  }, [persist]);

  const verifyLogin2fa = useCallback(async (code) => {
    const data = await api.post('/auth/2fa/verify-login', { code });
    persist(data.user);
    return data.user;
  }, [persist]);

  const register = useCallback(async (name, email, password) => {
    const data = await api.post('/auth/register', { name, email, password });
    persist(data.user);
    return data.user;
  }, [persist]);

  const logout = useCallback(async () => {
    await api.post('/auth/logout').catch(() => undefined);
    persist(null);
  }, [persist]);

  const updateProfile = useCallback(async ({ name, email, currentPassword, newPassword }) => {
    const payload = { name, email };
    if (newPassword) {
      payload.current_password = currentPassword;
      payload.new_password = newPassword;
    }
    const nextUser = await api.put('/auth/me', payload);
    persist(nextUser);
    return nextUser;
  }, [persist]);

  const setup2fa = useCallback(async () => api.post('/auth/2fa/setup'), []);

  const enable2fa = useCallback(async (code) => {
    const nextUser = await api.post('/auth/2fa/enable', { code });
    persist(nextUser);
    return nextUser;
  }, [persist]);

  const disable2fa = useCallback(async ({ code, password }) => {
    const nextUser = await api.post('/auth/2fa/disable', { code, password });
    persist(nextUser);
    return nextUser;
  }, [persist]);

  const value = useMemo(() => ({
    user,
    isReady,
    isLoggedIn: isReady && Boolean(user),
    login,
    verifyLogin2fa,
    register,
    logout,
    updateProfile,
    setup2fa,
    enable2fa,
    disable2fa,
  }), [
    user,
    isReady,
    login,
    verifyLogin2fa,
    register,
    logout,
    updateProfile,
    setup2fa,
    enable2fa,
    disable2fa,
  ]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
