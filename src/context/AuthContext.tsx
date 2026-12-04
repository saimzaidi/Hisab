import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  getRedirectResult,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  User as FirebaseUser,
} from 'firebase/auth';
import { auth, googleAuthProvider } from '../lib/firebase';
import { apiRequest, NetworkError } from '../lib/api';
import { clearAllOfflineData, getCachedUser, saveCachedUser } from '../lib/offlineStore';
import { UserProfile } from '../types';

interface AuthContextValue {
  user: UserProfile | null;
  loading: boolean;
  authMode: 'firebase' | 'local' | null;
  authError: string | null;
  getToken: () => Promise<string | null>;
  signInWithGoogle: () => Promise<void>;
  loginWithEmail: (email: string, password: string) => Promise<void>;
  signupWithEmail: (name: string, email: string, password: string) => Promise<void>;
  updateName: (name: string) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function formatFirebaseAuthError(err: unknown): string {
  const code =
    err && typeof err === 'object' && 'code' in err && typeof (err as { code: unknown }).code === 'string'
      ? (err as { code: string }).code
      : '';
  const hostname = typeof window !== 'undefined' ? window.location.hostname : '';

  if (code === 'auth/unauthorized-domain') {
    return `Google Sign-In is not authorized for "${hostname}". Add "${hostname}" in Firebase Console -> Authentication -> Settings -> Authorized domains, or sign in with Email & Password.`;
  }
  if (code === 'auth/popup-blocked') {
    return 'Popup was blocked by your browser. Please allow popups or try again.';
  }
  if (code === 'auth/network-request-failed') {
    return 'Network error while contacting Google Sign-In. Please check your connection.';
  }
  return err instanceof Error ? err.message : 'Google Sign-In failed.';
}

function isIOSStandalonePWA(): boolean {
  if (typeof window === 'undefined') return false;
  const ua = window.navigator.userAgent.toLowerCase();
  const isIOS = /iphone|ipad|ipod/.test(ua);
  const isStandalone =
    window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true;
  return isIOS && isStandalone;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [authMode, setAuthMode] = useState<'firebase' | 'local' | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  const firebaseUserRef = useRef<FirebaseUser | null>(null);
  const localTokenRef = useRef<string | null>(null);

  useEffect(() => {
    let active = true;
    const redirectPromise = getRedirectResult(auth).catch((err) => {
      if (active) {
        setAuthError(formatFirebaseAuthError(err));
      }
      return null;
    });

    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      firebaseUserRef.current = fbUser;
      if (fbUser) {
        localTokenRef.current = null;
        try {
          const token = await fbUser.getIdToken();
          const res = await apiRequest<{ user: UserProfile }>('/api/auth/me', { token });
          if (!active) return;
          setUser(res.user);
          setAuthMode('firebase');
          setAuthError(null);
          await saveCachedUser(res.user);
        } catch (err) {
          if (!active) return;
          if (err instanceof NetworkError || !navigator.onLine) {
            const cached = await getCachedUser();
            if (cached && active) {
              setUser(cached);
              setAuthMode('firebase');
            }
          } else {
            setAuthError(err instanceof Error ? err.message : 'Failed to verify Google account.');
            setUser(null);
            setAuthMode(null);
          }
        } finally {
          if (active) setLoading(false);
        }
      } else {
        await redirectPromise;
        if (!active || auth.currentUser) {
          return;
        }
        try {
          const res = await apiRequest<{ user: UserProfile }>('/api/auth/me');
          if (!active) return;
          setUser(res.user);
          setAuthMode('local');
          await saveCachedUser(res.user);
        } catch (err) {
          if (!active) return;
          if (err instanceof NetworkError || !navigator.onLine) {
            const cached = await getCachedUser();
            if (cached && active) {
              setUser(cached);
              setAuthMode('local');
            } else {
              setUser(null);
              setAuthMode(null);
            }
          } else if (!localTokenRef.current) {
            setUser(null);
            setAuthMode(null);
          }
        } finally {
          if (active) setLoading(false);
        }
      }
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  const getToken = useCallback(async (): Promise<string | null> => {
    if (localTokenRef.current) {
      return localTokenRef.current;
    }
    if (firebaseUserRef.current) {
      try {
        return await firebaseUserRef.current.getIdToken();
      } catch {
        return null;
      }
    }
    return null;
  }, []);

  const signInWithGoogle = useCallback(async () => {
    setAuthError(null);
    if (isIOSStandalonePWA()) {
      await signInWithRedirect(auth, googleAuthProvider);
      return;
    }

    try {
      const result = await signInWithPopup(auth, googleAuthProvider);
      firebaseUserRef.current = result.user;
      localTokenRef.current = null;
      const token = await result.user.getIdToken();
      const res = await apiRequest<{ user: UserProfile }>('/api/auth/me', { token });
      setUser(res.user);
      setAuthMode('firebase');
      await saveCachedUser(res.user);
    } catch (err) {
      const code =
        err && typeof err === 'object' && 'code' in err && typeof (err as { code: unknown }).code === 'string'
          ? (err as { code: string }).code
          : '';

      if (
        code === 'auth/popup-blocked' ||
        code === 'auth/operation-not-supported-in-this-environment'
      ) {
        await signInWithRedirect(auth, googleAuthProvider);
        return;
      }
      if (code === 'auth/popup-closed-by-user') {
        return;
      }
      throw new Error(formatFirebaseAuthError(err));
    }
  }, []);

  const loginWithEmail = useCallback(async (email: string, password: string) => {
    setAuthError(null);
    const res = await apiRequest<{ token: string; user: UserProfile }>('/api/auth/login', {
      method: 'POST',
      body: { email, password },
    });
    if (!res?.token || !res?.user) {
      throw new Error('Sign in failed. Please open Hisab directly in Safari or Chrome and try again.');
    }
    if (auth.currentUser) {
      await signOut(auth).catch(() => {});
    }
    firebaseUserRef.current = null;
    localTokenRef.current = res.token;
    setUser(res.user);
    setAuthMode('local');
    await saveCachedUser(res.user);
  }, []);

  const signupWithEmail = useCallback(async (name: string, email: string, password: string) => {
    setAuthError(null);
    const res = await apiRequest<{ token: string; user: UserProfile }>('/api/auth/signup', {
      method: 'POST',
      body: { name, email, password },
    });
    if (!res?.token || !res?.user) {
      throw new Error('Sign up failed. Please open Hisab directly in Safari or Chrome and try again.');
    }
    if (auth.currentUser) {
      await signOut(auth).catch(() => {});
    }
    firebaseUserRef.current = null;
    localTokenRef.current = res.token;
    setUser(res.user);
    setAuthMode('local');
    await saveCachedUser(res.user);
  }, []);

  const updateName = useCallback(
    async (name: string) => {
      const token = await getToken();
      const res = await apiRequest<{ user: UserProfile }>('/api/auth/profile', {
        method: 'PATCH',
        token,
        body: { name },
      });
      setUser(res.user);
      await saveCachedUser(res.user);
    },
    [getToken]
  );

  const logout = useCallback(async () => {
    localTokenRef.current = null;
    firebaseUserRef.current = null;
    setUser(null);
    setAuthMode(null);
    setAuthError(null);
    await clearAllOfflineData();
    await apiRequest('/api/auth/logout', { method: 'POST' }).catch(() => {});
    if (auth.currentUser) {
      await signOut(auth);
    }
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        authMode,
        authError,
        getToken,
        signInWithGoogle,
        loginWithEmail,
        signupWithEmail,
        updateName,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
