import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import api, { TOKEN_KEY } from '../api/axiosInstance.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [therapist, setTherapist] = useState(null);
  const [loading, setLoading] = useState(Boolean(localStorage.getItem(TOKEN_KEY)));

  const logout = useCallback(() => {
    localStorage.removeItem(TOKEN_KEY);
    setTherapist(null);
  }, []);

  // Restore the session on page load.
  useEffect(() => {
    if (!localStorage.getItem(TOKEN_KEY)) return;
    api
      .get('/auth/me')
      .then((res) => setTherapist(res.data.therapist))
      .catch(() => localStorage.removeItem(TOKEN_KEY))
      .finally(() => setLoading(false));
  }, []);

  // The axios interceptor fires this when the server says the token is no longer valid.
  useEffect(() => {
    const handler = () => setTherapist(null);
    window.addEventListener('unfazed:logout', handler);
    return () => window.removeEventListener('unfazed:logout', handler);
  }, []);

  const authenticate = useCallback(async (path, payload) => {
    const res = await api.post(path, payload);
    localStorage.setItem(TOKEN_KEY, res.data.token);
    setTherapist(res.data.therapist);
    return res.data.therapist;
  }, []);

  const value = useMemo(
    () => ({
      therapist,
      loading,
      isAuthenticated: Boolean(therapist),
      login: (data) => authenticate('/auth/login', data),
      register: (data) => authenticate('/auth/register', data),
      logout,
      setTherapist,
    }),
    [therapist, loading, authenticate, logout]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
