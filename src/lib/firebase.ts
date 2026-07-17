import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getFirestore,
  initializeFirestore,
  memoryLocalCache,
  type Firestore,
} from 'firebase/firestore';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import { isMockMode } from '@/lib/mockMode';
import { mockDb } from '@/lib/localFirestore';

declare global {
  interface Window {
    __hidevsFirestore?: Firestore;
  }
}

const useMock = isMockMode();

let dbInstance: Firestore | typeof mockDb;
let auth: ReturnType<typeof getAuth> | null = null;
let googleProvider: GoogleAuthProvider | null = null;

if (useMock) {
  dbInstance = mockDb;
} else {
  const firebaseConfig = {
    apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
    authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
    projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
    storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
    messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
    appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
    measurementId: process.env.NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID,
  };

  const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApp();

  let firestore: Firestore | null = null;

  function getDb(): Firestore {
    if (typeof window !== 'undefined' && window.__hidevsFirestore) {
      return window.__hidevsFirestore;
    }
    if (firestore) {
      if (typeof window !== 'undefined') window.__hidevsFirestore = firestore;
      return firestore;
    }
    if (typeof window === 'undefined') {
      firestore = getFirestore(app);
      return firestore;
    }
    try {
      if (process.env.NODE_ENV === 'development') {
        firestore = initializeFirestore(app, { localCache: memoryLocalCache() });
      } else {
        firestore = getFirestore(app);
      }
    } catch {
      firestore = getFirestore(app);
    }
    window.__hidevsFirestore = firestore;
    return firestore;
  }

  dbInstance = getDb();
  auth = getAuth(app);
  googleProvider = new GoogleAuthProvider();
}

export { auth, googleProvider };
// Typed loosely so mock + Firebase share one export for remaining call sites.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const db = dbInstance as any;
