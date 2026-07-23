import { OAuth2Client } from 'google-auth-library';

const CHAT_SERVICE_ACCOUNT_EMAIL = 'chat@system.gserviceaccount.com';

let client: OAuth2Client | null = null;

function getClient(): OAuth2Client {
  if (!client) client = new OAuth2Client();
  return client;
}

function extractBearerToken(authorizationHeader: string | null): string | null {
  if (!authorizationHeader) return null;
  const match = authorizationHeader.match(/^Bearer\s+(.+)$/i);
  return match?.[1]?.trim() || null;
}

/**
 * Verifies an incoming Google Chat webhook request per Google's recommended
 * check: https://developers.google.com/workspace/chat/authenticate-authorize-chat-app
 * — the bearer token must be a valid ID token issued to `chat@system.gserviceaccount.com`
 * with our Chat app's project number as the audience.
 */
export async function verifyGoogleChat(req: Request): Promise<boolean> {
  const token = extractBearerToken(req.headers.get('authorization'));
  if (!token) return false;

  const audience = process.env.GOOGLE_CHAT_PROJECT_NUMBER;
  if (!audience) {
    console.error('GOOGLE_CHAT_PROJECT_NUMBER is not configured');
    return false;
  }

  try {
    const ticket = await getClient().verifyIdToken({ idToken: token, audience });
    const payload = ticket.getPayload();
    return !!payload && payload.email === CHAT_SERVICE_ACCOUNT_EMAIL && payload.email_verified === true;
  } catch (error) {
    console.error('Google Chat token verification failed:', error);
    return false;
  }
}
