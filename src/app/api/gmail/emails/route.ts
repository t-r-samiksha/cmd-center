import { NextResponse } from 'next/server';
import { google } from 'googleapis';

const oauth2Client = new google.auth.OAuth2(
  process.env.GMAIL_OAUTH_CLIENT_ID,
  process.env.GMAIL_OAUTH_CLIENT_SECRET,
  'https://developers.google.com/oauthplayground' // Redirect URI (standard placeholder for refresh token usage)
);

oauth2Client.setCredentials({
  refresh_token: process.env.GMAIL_OAUTH_REFRESH_TOKEN,
});

const gmail = google.gmail({ version: 'v1', auth: oauth2Client });

export async function GET(req: Request) {
  try {
    const targetLabel = process.env.GMAIL_TARGET_LABEL;
    if (!targetLabel) {
      return NextResponse.json({ error: 'GMAIL_TARGET_LABEL is not set in env' }, { status: 400 });
    }

    // Find the label ID for the target label
    const labelsRes = await gmail.users.labels.list({ userId: 'me' });
    const label = labelsRes.data.labels?.find((l) => l.name === targetLabel);

    if (!label || !label.id) {
      return NextResponse.json({ error: `Label '${targetLabel}' not found in Gmail account.` }, { status: 404 });
    }

    // Fetch messages with this label
    const messagesRes = await gmail.users.messages.list({
      userId: 'me',
      labelIds: [label.id],
      maxResults: 20,
    });

    const messages = messagesRes.data.messages || [];
    
    // Fetch full details for each message
    const fullMessages = await Promise.all(
      messages.map(async (msg) => {
        const detail = await gmail.users.messages.get({
          userId: 'me',
          id: msg.id!,
        });

        const headers = detail.data.payload?.headers || [];
        const subject = headers.find((h) => h.name === 'Subject')?.value || 'No Subject';
        const from = headers.find((h) => h.name === 'From')?.value || 'Unknown';
        const date = headers.find((h) => h.name === 'Date')?.value || '';
        
        let body = '';
        // Extract plain text body
        const parts = detail.data.payload?.parts || [];
        if (parts.length > 0) {
          const textPart = parts.find((p) => p.mimeType === 'text/plain');
          if (textPart?.body?.data) {
            body = Buffer.from(textPart.body.data, 'base64').toString('utf-8');
          } else {
            // fallback if it's html only or nested
            const htmlPart = parts.find((p) => p.mimeType === 'text/html');
            if (htmlPart?.body?.data) {
              body = Buffer.from(htmlPart.body.data, 'base64').toString('utf-8').replace(/<[^>]*>?/gm, ''); // primitive strip tags
            }
          }
        } else if (detail.data.payload?.body?.data) {
           body = Buffer.from(detail.data.payload.body.data, 'base64').toString('utf-8');
        }

        return {
          id: detail.data.id,
          threadId: detail.data.threadId,
          subject,
          from,
          date,
          snippet: detail.data.snippet,
          body,
        };
      })
    );

    return NextResponse.json({ emails: fullMessages });

  } catch (error: any) {
    console.error('Gmail API error:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
