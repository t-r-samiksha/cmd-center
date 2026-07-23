import { cert, getApps, initializeApp, type App } from 'firebase-admin/app';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';

function createAdminApp(): App {
  const existing = getApps();
  if (existing.length > 0) {
    return existing[0]!;
  }

  const projectId = process.env.FIREBASE_PROJECT_ID;
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  const privateKey = process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, '\n');

  if (!projectId || !clientEmail || !privateKey) {
    throw new Error(
      'Missing Firebase Admin credentials: FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, and FIREBASE_PRIVATE_KEY must be set'
    );
  }

  return initializeApp({
    credential: cert({ projectId, clientEmail, privateKey }),
  });
}

const app = createAdminApp();

const firestore: Firestore = getFirestore(app);

// `getFirestore(app)` returns the same cached singleton across dev-server hot
// reloads, even though this module's own top-level code re-runs on each
// reload. Calling `.settings()` a second time on that already-active instance
// throws ("Firestore has already been initialized"), so gate it on a
// globalThis flag that survives module re-evaluation within the same process.
const globalForFirestore = globalThis as unknown as { __firestoreSettingsApplied?: boolean };
if (!globalForFirestore.__firestoreSettingsApplied) {
  // Firestore rejects `undefined` field values by default; this makes every
  // write across the server codebase silently drop them instead (matching
  // stripUndefinedDeep's behavior, without needing to call it everywhere).
  firestore.settings({ ignoreUndefinedProperties: true });
  globalForFirestore.__firestoreSettingsApplied = true;
}

export const db: Firestore = firestore;
