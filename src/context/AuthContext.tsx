import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, User as FirebaseUser } from 'firebase/auth';
import { auth, googleAuthProvider } from '../lib/firebase';
import { apiRequest } from '../lib/api';
import { UserProfile } from '../types';

interface AuthContextValue {
  user: UserProfile | null;
  loading: boolean;
  authMode: 'firebase' | 'local' | null;
  getToken: () => Promise<string | null>;
  signInWithGoogle: () => Promise<void>;
  loginWithEmail: (email: string, password: string) => Promise<void>;
  signupWithEmail: (name: string, email: string, password: string) => Promise<void>;
  updateName: (name: string) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [authMode, setAuthMode] = useState<'firebase' | 'local' | null>(null);

  const firebaseUserRef = useRef<FirebaseUser | null>(null);
  const localTokenRef = useRef<string | null>(null);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      firebaseUserRef.current = fbUser;
      if (fbUser) {
        localTokenRef.current = null;
        try {
          const token = await fbUser.getIdToken();
          const res = await apiRequest<{ user: UserProfile }>('/api/auth/me', { token });
          setUser(res.user);
          setAuthMode('firebase');
        } catch (err) {
          console.error('Failed to sync Google account:', err);
          setUser(null);
          setAuthMode(null);
        } finally {
          setLoading(false);
        }
      } else {
        if (!localTokenRef.current) {
          setUser(null);
          setAuthMode(null);
        }
        setLoading(false);
      }
    });

    return () => unsubscribe();
  }, []);

  const getToken = useCallback(async (): Promise<string | null> => {
    if (localTokenRef.current) {
      return localTokenRef.current;
    }
    if (firebaseUserRef.current) {
      return await firebaseUserRef.current.getIdToken();
    }
    return null;
  }, []);

  const signInWithGoogle = useCallback(async () => {
    const result = await signInWithPopup(auth, googleAuthProvider);
    firebaseUserRef.current = result.user;
    localTokenRef.current = null;
    const token = await result.user.getIdToken();
    const res = await apiRequest<{ user: UserProfile }>('/api/auth/me', { token });
    setUser(res.user);
    setAuthMode('firebase');
  }, []);

  const loginWithEmail = useCallback(async (email: string, password: string) => {
    const res = await apiRequest<{ token: string; user: UserProfile }>('/api/auth/login', {
      method: 'POST',
      body: { email, password },
    });
    if (auth.currentUser) {
      await signOut(auth).catch(() => {});
    }
    firebaseUserRef.current = null;
    localTokenRef.current = res.token;
    setUser(res.user);
    setAuthMode('local');
  }, []);

  const signupWithEmail = useCallback(async (name: string, email: string, password: string) => {
    const res = await apiRequest<{ token: string; user: UserProfile }>('/api/auth/signup', {
      method: 'POST',
      body: { name, email, password },
    });
    if (auth.currentUser) {
      await signOut(auth).catch(() => {});
    }
    firebaseUserRef.current = null;
    localTokenRef.current = res.token;
    setUser(res.user);
    setAuthMode('local');
  }, []);

  const updateName = useCallback(
    async (name: string) => {
      const token = await getToken();
      if (!token) throw new Error('Session expired. Please sign in again.');
      const res = await apiRequest<{ user: UserProfile }>('/api/auth/profile', {
        method: 'PATCH',
        token,
        body: { name },
      });
      setUser(res.user);
    },
    [getToken]
  );

  const logout = useCallback(async () => {
    localTokenRef.current = null;
    firebaseUserRef.current = null;
    setUser(null);
    setAuthMode(null);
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
