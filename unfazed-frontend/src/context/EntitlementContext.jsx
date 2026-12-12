import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import api from '../api/axiosInstance.js';
import { useAuth } from './AuthContext.jsx';

const EntitlementContext = createContext(null);

/** Loads what the logged-in therapist's plan allows. The server decides; this only displays it. */
export function EntitlementProvider({ children }) {
  const { isAuthenticated } = useAuth();
  const [data, setData] = useState(null);

  const refresh = useCallback(async () => {
    try { const r = await api.get('/subscription/entitlements'); setData(r.data); } catch { setData(null); }
  }, []);
  useEffect(() => { if (isAuthenticated) refresh(); else setData(null); }, [isAuthenticated, refresh]);

  const value = useMemo(() => ({ data, loading: isAuthenticated && !data, refresh }), [data, isAuthenticated, refresh]);
  return <EntitlementContext.Provider value={value}>{children}</EntitlementContext.Provider>;
}

export const useEntitlements = () => {
  const ctx = useContext(EntitlementContext);
  if (!ctx) throw new Error('useEntitlements must be used inside EntitlementProvider');
  return ctx;
};
