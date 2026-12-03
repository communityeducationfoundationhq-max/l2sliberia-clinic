import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { get, post } from './api.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [state, setState] = useState({ loading: true, user: null, mfa: null, permissions: [], patient: null, error: null });

  const refresh = useCallback(async () => {
    try {
      const me = await get('/api/auth/me');
      setState({ loading: false, user: me.user, mfa: me.mfa || null, permissions: me.permissions || [], patient: me.patient || null, error: null });
      return me;
    } catch (err) {
      setState((s) => ({ ...s, loading: false, error: err.message }));
      return null;
    }
  }, []);

  useEffect(() => { refresh(); }, [refresh]);

  const logout = useCallback(async () => {
    try { await post('/api/auth/logout'); } catch { /* still clear locally */ }
    await refresh();
  }, [refresh]);

  const can = useCallback((perm) => state.permissions.includes(perm), [state.permissions]);

  return <AuthContext.Provider value={{ ...state, refresh, logout, can }}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}

// Where a signed-in person must go before anything else.
export function gateFor(auth) {
  const { user, mfa } = auth;
  if (!user) return null;
  if (user.is_staff && mfa && !mfa.enabled) return '/staff/two-step-setup';
  if (user.is_staff && mfa && !mfa.passed) return '/staff/two-step';
  if (user.must_change_password) return '/account/new-password';
  return null;
}

export function homeFor(auth) {
  if (!auth.user) return '/';
  if (!auth.user.is_staff) return '/my';
  if (auth.can('dashboard.admin')) return '/staff/dashboard';
  if (auth.can('patients.view')) return '/staff/patients';
  return '/staff/account';
}
