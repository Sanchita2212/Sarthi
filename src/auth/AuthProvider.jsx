import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { isSupabaseConfigured, supabase } from '../services/supabase.js';

const AuthContext = createContext(null);

export function AuthProvider({ children, authClient = supabase, configured = isSupabaseConfigured }) {
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(configured);

  useEffect(() => {
    if (!configured || !authClient) {
      setSession(null);
      setLoading(false);
      return undefined;
    }
    let active = true;
    authClient.auth.getSession().then(({ data }) => {
      if (active) {
        setSession(data?.session || null);
        setLoading(false);
      }
    });
    const { data } = authClient.auth.onAuthStateChange((_event, nextSession) => {
      if (active) setSession(nextSession || null);
    });
    return () => {
      active = false;
      data?.subscription?.unsubscribe();
    };
  }, [authClient, configured]);

  const value = useMemo(() => ({
    configured,
    loading,
    session,
    user: session?.user || null,
    signIn: async (email, password) => {
      if (!configured || !authClient) {
        return { error: new Error('Supabase Auth is not configured') };
      }
      return authClient.auth.signInWithPassword({ email, password });
    },
    signOut: async () => {
      if (!authClient) return { error: null };
      return authClient.auth.signOut();
    },
  }), [authClient, configured, loading, session]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (value) return value;
  return {
    configured: false,
    loading: false,
    session: null,
    user: null,
    signIn: async () => ({ error: new Error('Supabase Auth is not configured') }),
    signOut: async () => ({ error: null }),
  };
}
