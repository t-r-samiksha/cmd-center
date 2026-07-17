import { NextResponse } from 'next/server';
import { db } from '@/lib/firebase';
import { doc, setDoc } from 'firebase/firestore';

function generateRandomCode() {
  return Math.floor(100000 + Math.random() * 900000).toString();
}

export async function POST(req: Request) {
  try {
    const { email } = await req.json();

    if (!email) {
      return NextResponse.json({ error: 'Email is required' }, { status: 400 });
    }

    const emailLower = email.toLowerCase();
    if (emailLower !== 'samayasri2005@gmail.com' && emailLower !== 'rakesh@hidevs.xyz') {
      return NextResponse.json({ error: 'Unauthorized email' }, { status: 403 });
    }

    const code = generateRandomCode();
    // Expiry in 15 mins
    const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();

    // We store the code with the code as the document ID for easy lookup
    // Or we could store it under the user's email. Let's use the code as the Doc ID.
    await setDoc(doc(db, 'telegram_otps', code), {
      email: emailLower,
      code,
      expiresAt,
      createdAt: new Date().toISOString(),
    });

    return NextResponse.json({ code });
  } catch (error) {
    console.error('Error generating OTP:', error);
    return NextResponse.json({ error: 'Failed to generate OTP' }, { status: 500 });
  }
}
