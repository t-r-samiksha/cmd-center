import { NextResponse } from 'next/server';
import { google } from 'googleapis';
import { db } from '@/lib/firebase';
import { doc, updateDoc } from 'firebase/firestore';

const oauth2Client = new google.auth.OAuth2(
  process.env.GMAIL_OAUTH_CLIENT_ID,
  process.env.GMAIL_OAUTH_CLIENT_SECRET,
  'https://developers.google.com/oauthplayground'
);

oauth2Client.setCredentials({
  refresh_token: process.env.GMAIL_OAUTH_REFRESH_TOKEN,
});

const gmail = google.gmail({ version: 'v1', auth: oauth2Client });

export async function POST(req: Request) {
  try {
    const { to, subject, body, threadId, draftId } = await req.json();

    if (!to || !body) {
      return NextResponse.json({ error: 'Missing to or body' }, { status: 400 });
    }

    // Construct raw email
    const messageParts = [
      `To: ${to}`,
      `Subject: ${subject}`,
      'Content-Type: text/plain; charset=utf-8',
      'MIME-Version: 1.0',
      '',
      body,
    ];

    const message = messageParts.join('\n');
    const encodedMessage = Buffer.from(message)
      .toString('base64')
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');

    const res = await gmail.users.messages.send({
      userId: 'me',
      requestBody: {
        raw: encodedMessage,
        threadId: threadId || undefined,
      },
    });

    if (draftId) {
      try {
        await updateDoc(doc(db, 'gmail_drafts', draftId), {
          status: 'sent',
          sentAt: new Date().toISOString()
        });
      } catch (err) {
        console.error('Failed to update draft status in Firebase', err);
      }
    }

    return NextResponse.json({ success: true, messageId: res.data.id });
  } catch (error: any) {
    console.error('Gmail Send Error:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
