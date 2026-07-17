import { initializeApp, getApps, getApp } from 'firebase/app';
import { getFirestore } from 'firebase/firestore';

const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_CLICKUP_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_CLICKUP_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_CLICKUP_FIREBASE_PROJECT_ID,
  storageBucket: process.env.NEXT_PUBLIC_CLICKUP_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.NEXT_PUBLIC_CLICKUP_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_CLICKUP_FIREBASE_APP_ID,
  measurementId: process.env.NEXT_PUBLIC_CLICKUP_FIREBASE_MEASUREMENT_ID,
};

// Initialize Secondary App
const clickupApp = getApps().length === 0 || !getApps().find(app => app.name === 'clickup')
  ? initializeApp(firebaseConfig, 'clickup')
  : getApp('clickup');

export const clickupDb = getFirestore(clickupApp);
