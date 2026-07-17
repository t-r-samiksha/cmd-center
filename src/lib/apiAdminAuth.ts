import { doc, getDoc } from '@/lib/fs';
import { db } from './firebase';

export type AdminAuthResult =
  | { ok: true; uid: string; email: string }
  | { ok: false; status: number; error: string };

async function verifyIdToken(idToken: string): Promise<{ uid: string; email: string } | null> {
  const apiKey = process.env.NEXT_PUBLIC_FIREBASE_API_KEY;
  if (!apiKey) {
    console.error('NEXT_PUBLIC_FIREBASE_API_KEY is not set');
    return null;
  }

  const res = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${apiKey}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken }),
    }
  );

  if (!res.ok) {
    return null;
  }

  const data = await res.json();
  const user = data?.users?.[0];
  if (!user?.localId) return null;

  return {
    uid: user.localId,
    email: (user.email || '').toLowerCase().trim(),
  };
}

export async function requireAdminRequest(req: Request): Promise<AdminAuthResult> {
  const authHeader = req.headers.get('authorization') || '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  const idToken = match?.[1]?.trim();

  if (!idToken) {
    return { ok: false, status: 401, error: 'Missing Authorization Bearer token' };
  }

  const identity = await verifyIdToken(idToken);
  if (!identity) {
    return { ok: false, status: 401, error: 'Invalid or expired session' };
  }

  const userDoc = await getDoc(doc(db, 'users', identity.uid));
  if (!userDoc.exists()) {
    return { ok: false, status: 403, error: 'User profile not found' };
  }

  const role = userDoc.data().role;
  if (role !== 'admin') {
    return { ok: false, status: 403, error: 'Admin access required' };
  }

  return { ok: true, uid: identity.uid, email: identity.email };
}
