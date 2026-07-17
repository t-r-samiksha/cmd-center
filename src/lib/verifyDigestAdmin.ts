import { collection, getDocs, query, where } from '@/lib/fs';
import { db } from './firebase';

export async function verifyDigestAdmin(requesterEmail?: string | null): Promise<boolean> {
  if (!requesterEmail) return false;
  const email = requesterEmail.toLowerCase().trim();

  if (email === 'samayasri2005@gmail.com') return true;

  try {
    const usersQ = query(collection(db, 'users'), where('email', '==', email));
    const usersSnap = await getDocs(usersQ);
    for (const docSnap of usersSnap.docs) {
      if (docSnap.data().role === 'admin') return true;
    }

    const whitelistSnap = await getDocs(collection(db, 'whitelist'));
    for (const docSnap of whitelistSnap.docs) {
      const d = docSnap.data();
      const docEmail = (d.email || docSnap.id).toLowerCase().trim();
      if (docEmail === email && d.role === 'admin') return true;
    }
  } catch (e) {
    console.error('Admin verification failed:', e);
  }

  return false;
}
