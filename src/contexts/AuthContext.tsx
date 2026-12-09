import { onIdTokenChanged, signInWithPopup, signOut, User } from 'firebase/auth';
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { auth, googleAuthProvider } from '../lib/firebase';
import { ThemeMode, useTheme } from './ThemeContext';

export interface UserProfile {
  id: number;
  uid: string;
  email: string;
  username: string;
  displayName: string;
  bio: string;
  avatarUrl: string;
  coverUrl: string;
  businessName: string;
  phone: string;
  accountType: 'personal' | 'business';
  status: 'active' | 'suspended';
  isVerified: boolean;
}

export interface RoleInfo {
  id: number;
  slug: string;
  nameEn: string;
  nameBn: string;
  priority: number;
}

export interface PlatformInfo {
  appName: string;
  appNameBn: string;
  logoUrl: string;
  defaultLanguage: 'en' | 'bn';
  defaultTheme: ThemeMode;
  registrationOpen: boolean;
  maintenanceMode: boolean;
  notificationsEnabled: boolean;
}

export interface AuthSession {
  profile: UserProfile;
  role: RoleInfo;
  permissions: Record<string, boolean>;
  features: Record<string, boolean>;
  globalFeatures: Record<string, boolean>;
  preferences: {
    language: 'en' | 'bn';
    theme: ThemeMode;
    emailNotifications: boolean;
    pushNotifications: boolean;
  };
  platform: PlatformInfo;
}

interface AuthContextValue {
  firebaseUser: User | null;
  session: AuthSession | null;
  platform: PlatformInfo | null;
  globalFeatures: Record<string, boolean>;
  loading: boolean;
  authError: string | null;
  signInWithGoogle: () => Promise<void>;
  logout: () => Promise<void>;
  refreshSession: () => Promise<void>;
  apiFetch: <T = any>(url: string, options?: RequestInit) => Promise<T>;
  hasFeature: (key: string) => boolean;
  hasPermission: (key: string) => boolean;
  isAdmin: boolean;
  isOwner: boolean;
  syncLanguage: (lang: 'en' | 'bn') => Promise<void>;
  syncTheme: (mode: ThemeMode) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { i18n } = useTranslation();
  const { setTheme } = useTheme();
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [session, setSession] = useState<AuthSession | null>(null);
  const [platform, setPlatform] = useState<PlatformInfo | null>(null);
  const [globalFeatures, setGlobalFeatures] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);

  // Hold ID token strictly in JS memory, never in localStorage
  const tokenRef = useRef<string | null>(null);

  const apiFetch = useCallback(async <T = any>(url: string, options: RequestInit = {}): Promise<T> => {
    const headers = new Headers(options.headers || {});
    if (tokenRef.current) {
      headers.set('Authorization', `Bearer ${tokenRef.current}`);
    }
    if (!(options.body instanceof FormData) && !headers.has('Content-Type') && options.body) {
      headers.set('Content-Type', 'application/json');
    }

    const res = await fetch(url, { ...options, headers });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err: any = new Error(data.error || `Request failed (${res.status})`);
      err.status = res.status;
      err.code = data.code;
      err.featureKey = data.featureKey;
      throw err;
    }
    return data as T;
  }, []);

  const loadBootstrap = useCallback(async (user: User | null) => {
    setAuthError(null);
    try {
      if (user) {
        tokenRef.current = await user.getIdToken();
      } else {
        tokenRef.current = null;
      }
      const data = await apiFetch<any>('/api/bootstrap');
      setPlatform(data.platform || null);
      setGlobalFeatures(data.globalFeatures || {});
      setSession(data.auth || null);

      if (data.auth?.preferences) {
        const pref = data.auth.preferences;
        if (pref.language === 'en' || pref.language === 'bn') {
          i18n.changeLanguage(pref.language);
          window.localStorage.setItem('hb_lang', pref.language);
        }
        if (pref.theme === 'light' || pref.theme === 'dark' || pref.theme === 'system') {
          setTheme(pref.theme);
        }
      } else if (data.platform && !window.localStorage.getItem('hb_lang')) {
        i18n.changeLanguage(data.platform.defaultLanguage || 'en');
      }
    } catch (err: any) {
      if (err?.code === 'ACCOUNT_SUSPENDED') {
        setAuthError('SUSPENDED');
      } else if (err?.code === 'MAINTENANCE_MODE') {
        setAuthError('MAINTENANCE');
      } else if (err?.code === 'REGISTRATION_CLOSED') {
        setAuthError('REGISTRATION_CLOSED');
      } else {
        console.error('Bootstrap failed:', err);
      }
      setSession(null);
    } finally {
      setLoading(false);
    }
  }, [apiFetch, i18n, setTheme]);

  useEffect(() => {
    const unsub = onIdTokenChanged(auth, (user) => {
      setFirebaseUser(user);
      loadBootstrap(user);
    });
    return () => unsub();
  }, [loadBootstrap]);

  const signInWithGoogle = async () => {
    setAuthError(null);
    try {
      const result = await signInWithPopup(auth, googleAuthProvider);
      await loadBootstrap(result.user);
    } catch (err: any) {
      if (err?.code !== 'auth/popup-closed-by-user') {
        setAuthError(err?.message || 'Sign-in failed.');
      }
    }
  };

  const logout = async () => {
    tokenRef.current = null;
    await signOut(auth);
    setSession(null);
    setAuthError(null);
  };

  const refreshSession = useCallback(async () => {
    await loadBootstrap(auth.currentUser);
  }, [loadBootstrap]);

  const hasFeature = useCallback(
    (key: string) => {
      if (session) {
        return session.features[key] !== false;
      }
      return globalFeatures[key] !== false;
    },
    [session, globalFeatures]
  );

  const hasPermission = useCallback(
    (key: string) => {
      if (!session) return false;
      if (session.role.slug === 'owner') return true;
      return Boolean(session.permissions[key]);
    },
    [session]
  );

  const isOwner = session?.role.slug === 'owner';
  const isAdmin = Boolean(isOwner || session?.permissions['admin.access']);

  const syncLanguage = async (lang: 'en' | 'bn') => {
    i18n.changeLanguage(lang);
    window.localStorage.setItem('hb_lang', lang);
    if (session) {
      try {
        await apiFetch('/api/me/preferences', {
          method: 'PATCH',
          body: JSON.stringify({ language: lang }),
        });
      } catch {
        // Non-fatal if offline
      }
    }
  };

  const syncTheme = async (mode: ThemeMode) => {
    setTheme(mode);
    if (session) {
      try {
        await apiFetch('/api/me/preferences', {
          method: 'PATCH',
          body: JSON.stringify({ theme: mode }),
        });
      } catch {
        // Non-fatal if offline
      }
    }
  };

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        session,
        platform,
        globalFeatures,
        loading,
        authError,
        signInWithGoogle,
        logout,
        refreshSession,
        apiFetch,
        hasFeature,
        hasPermission,
        isAdmin,
        isOwner,
        syncLanguage,
        syncTheme,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
};
