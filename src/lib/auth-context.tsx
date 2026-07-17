'use client';

import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  isMockMode,
  isMockAllowedEmail,
  MOCK_ALLOWED_EMAILS,
  MOCK_SESSION_KEY,
} from '@/lib/mockMode';
import { ensureLocalDbSeeded } from '@/lib/localFirestore';

export type AppUser = {
  uid: string;
  email: string | null;
  displayName: string | null;
};

interface AuthContextType {
  user: AppUser | null;
  role: 'admin' | 'employee' | null;
  loading: boolean;
  /** Mock mode: pass email. Firebase mode: ignore arg (Google popup). */
  signIn: (email?: string) => Promise<void>;
  logout: () => Promise<void>;
  mockMode: boolean;
  allowedEmails: readonly string[];
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

function displayNameFor(email: string): string {
  const local = email.split('@')[0] || 'User';
  return local
    .replace(/[._]/g, ' ')
    .replace(/\d+/g, ' ')
    .trim()
    .replace(/\b\w/g, (c) => c.toUpperCase()) || 'User';
}

function readMockSession(): AppUser | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(MOCK_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AppUser;
    if (!isMockAllowedEmail(parsed.email)) return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeMockSession(user: AppUser | null) {
  if (typeof window === 'undefined') return;
  if (!user) window.localStorage.removeItem(MOCK_SESSION_KEY);
  else window.localStorage.setItem(MOCK_SESSION_KEY, JSON.stringify(user));
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const mockMode = isMockMode();
  const [user, setUser] = useState<AppUser | null>(null);
  const [role, setRole] = useState<'admin' | 'employee' | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (mockMode) {
      ensureLocalDbSeeded();
      const session = readMockSession();
      if (session) {
        setUser(session);
        setRole('admin');
      }
      setLoading(false);
      return;
    }

    let unsub = () => {};
    (async () => {
      const { onAuthStateChanged, signOut } = await import('firebase/auth');
      const { auth, db } = await import('./firebase');
      const { doc, getDoc, setDoc, deleteDoc } = await import('./fs');

      if (!auth) {
        setLoading(false);
        return;
      }

      unsub = onAuthStateChanged(auth, async (fbUser) => {
        if (fbUser) {
          const isAdminEmail = fbUser.email === 'samayasri2005@gmail.com';
          const userDoc = await getDoc(doc(db, 'users', fbUser.uid));
          let finalRole: 'admin' | 'employee' | null = null;

          if (userDoc.exists()) {
            const userData = userDoc.data() as { status?: string; role?: 'admin' | 'employee' };
            if (userData.status === 'former') {
              await signOut(auth);
              alert('Your access has been revoked. Status: Former Employee');
              setLoading(false);
              return;
            }
            finalRole = userData.role || 'employee';
          } else if (isAdminEmail) {
            await setDoc(doc(db, 'users', fbUser.uid), {
              email: fbUser.email,
              displayName: fbUser.displayName,
              role: 'admin',
              createdAt: new Date().toISOString(),
            });
            finalRole = 'admin';
          } else {
            const whitelistDoc = await getDoc(
              doc(db, 'whitelist', fbUser.email?.toLowerCase() || '')
            );
            if (whitelistDoc.exists()) {
              const whitelistData = whitelistDoc.data() as {
                role?: 'admin' | 'employee';
                name?: string;
                designation?: string;
                team?: string;
              };
              const nextRole = whitelistData.role || 'employee';
              await setDoc(doc(db, 'users', fbUser.uid), {
                email: fbUser.email,
                displayName: whitelistData.name || fbUser.displayName,
                role: nextRole,
                designation: whitelistData.designation || '',
                team: whitelistData.team || '',
                status: 'active',
                createdAt: new Date().toISOString(),
              });
              await deleteDoc(doc(db, 'whitelist', fbUser.email?.toLowerCase() || ''));
              finalRole = nextRole;
            } else {
              await signOut(auth);
              alert('Unauthorized access. Only whitelisted HiDevs employees can access this platform.');
              setLoading(false);
              return;
            }
          }

          setUser({
            uid: fbUser.uid,
            email: fbUser.email,
            displayName: fbUser.displayName,
          });
          setRole(finalRole);
        } else {
          setUser(null);
          setRole(null);
        }
        setLoading(false);
      });
    })();

    return () => unsub();
  }, [mockMode]);

  const signIn = async (email?: string) => {
    if (mockMode) {
      const chosen = (email || '').toLowerCase().trim();
      if (!isMockAllowedEmail(chosen)) {
        alert('Unauthorized. Use one of the allowed demo emails.');
        return;
      }
      ensureLocalDbSeeded();
      const next: AppUser = {
        uid: `mock-${chosen}`,
        email: chosen,
        displayName: displayNameFor(chosen),
      };
      writeMockSession(next);
      setUser(next);
      setRole('admin');
      return;
    }

    try {
      const { signInWithPopup } = await import('firebase/auth');
      const { auth, googleProvider } = await import('./firebase');
      if (!auth || !googleProvider) throw new Error('Firebase auth not configured');
      await signInWithPopup(auth, googleProvider);
    } catch (error) {
      console.error('Error signing in with Google', error);
    }
  };

  const logout = async () => {
    if (mockMode) {
      writeMockSession(null);
      setUser(null);
      setRole(null);
      return;
    }
    try {
      const { signOut } = await import('firebase/auth');
      const { auth } = await import('./firebase');
      if (auth) await signOut(auth);
    } catch (error) {
      console.error('Error signing out', error);
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        role,
        loading,
        signIn,
        logout,
        mockMode,
        allowedEmails: MOCK_ALLOWED_EMAILS,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
