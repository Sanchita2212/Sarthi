import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { isSupabaseConfigured, supabase } from '../services/supabase.js';
import { STORAGE } from '../config/constants.js';
import { load, save } from '../services/storage.js';

const AuthContext = createContext(null);

const normalizeEmail = (email) => String(email || '').trim().toLowerCase();

function loadLocalUsers() {
  const users = load(STORAGE.AUTH_USERS);
  return Array.isArray(users) ? users : [];
}

function loadLocalSession() {
  const session = load(STORAGE.AUTH_SESSION);
  return session?.user?.email ? session : null;
}

function saveLocalSession(session) {
  if (session) {
    save(STORAGE.AUTH_SESSION, session);
  } else {
    try {
      localStorage.removeItem(STORAGE.AUTH_SESSION);
    } catch {
      // ignore storage errors
    }
  }
}

export function AuthProvider({ children, authClient = supabase, configured = isSupabaseConfigured }) {
  const useRemoteAuth = Boolean(configured && authClient);
  const [session, setSession] = useState(() => (useRemoteAuth ? null : loadLocalSession()));
  const [loading, setLoading] = useState(useRemoteAuth);

  useEffect(() => {
    if (!useRemoteAuth) {
      setSession(loadLocalSession());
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
  }, [authClient, useRemoteAuth]);

  const value = useMemo(() => {
    const user = session?.user || null;
    const role = user?.role && (user.role === 'mobilizer' || user.role === 'supervisor')
      ? user.role
      : (user?.user_metadata?.role || null);
    const name = user?.name || user?.user_metadata?.name || '';

    return {
      configured: true,
      isRemoteAuth: useRemoteAuth,
      loading,
      session,
      user: user ? { ...user, role, name } : null,
      role,
      register: async ({ name: fullName, email, password, role: userRole }) => {
        const cleanName = String(fullName || '').trim();
        const cleanEmail = normalizeEmail(email);
        const cleanRole = userRole === 'supervisor' ? 'supervisor' : 'mobilizer';
        if (!cleanName) return { error: new Error('Name is required.') };
        if (!cleanEmail) return { error: new Error('Email is required.') };
        if (!password) return { error: new Error('Password is required.') };

        if (useRemoteAuth && authClient.auth.signUp) {
          return authClient.auth.signUp({
            email: cleanEmail,
            password,
            options: { data: { name: cleanName, role: cleanRole } },
          });
        }

        const users = loadLocalUsers();
        if (users.some((u) => normalizeEmail(u.email) === cleanEmail)) {
          return { error: new Error('An account with this email is already registered.') };
        }
        const newUser = {
          id: `u-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          name: cleanName,
          email: cleanEmail,
          password,
          role: cleanRole,
          createdAt: Date.now(),
        };
        save(STORAGE.AUTH_USERS, [...users, newUser]);
        return { data: { user: { id: newUser.id, name: newUser.name, email: newUser.email, role: newUser.role } }, error: null };
      },
      signIn: async (email, password, expectedRole) => {
        const cleanEmail = normalizeEmail(email);
        if (!cleanEmail) return { error: new Error('Email is required.') };
        if (!password) return { error: new Error('Password is required.') };

        if (useRemoteAuth) {
          return authClient.auth.signInWithPassword({ email: cleanEmail, password });
        }

        const users = loadLocalUsers();
        const found = users.find((u) => normalizeEmail(u.email) === cleanEmail);
        if (!found) {
          return { error: new Error('Account not found. Please register first.') };
        }
        if (found.password !== password) {
          return { error: new Error('Incorrect password. Please try again.') };
        }
        if (expectedRole && found.role !== expectedRole) {
          return { error: new Error(`This email is registered as ${found.role}. Please switch to the ${found.role} login.`) };
        }
        const nextSession = {
          user: {
            id: found.id,
            email: found.email,
            name: found.name,
            role: found.role,
            user_metadata: { name: found.name, role: found.role },
          },
        };
        saveLocalSession(nextSession);
        setSession(nextSession);
        return { data: { session: nextSession }, error: null };
      },
      signOut: async () => {
        if (useRemoteAuth) {
          return authClient.auth.signOut();
        }
        saveLocalSession(null);
        setSession(null);
        return { error: null };
      },
    };
  }, [authClient, loading, session, useRemoteAuth]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (value) return value;
  return {
    configured: false,
    isRemoteAuth: false,
    isOutsideProvider: true,
    loading: false,
    session: null,
    user: null,
    role: null,
    register: async () => ({ error: new Error('AuthProvider is not mounted') }),
    signIn: async () => ({ error: new Error('AuthProvider is not mounted') }),
    signOut: async () => ({ error: null }),
  };
}
