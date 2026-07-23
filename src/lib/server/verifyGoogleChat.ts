import jwt, { type JwtHeader, type SigningKeyCallback } from 'jsonwebtoken';
import jwksClient from 'jwks-rsa';

const CHAT_SERVICE_ACCOUNT_EMAIL = 'chat@system.gserviceaccount.com';
const JWKS_URI = `https://www.googleapis.com/service_accounts/v1/jwk/${CHAT_SERVICE_ACCOUNT_EMAIL}`;

const client = jwksClient({
  jwksUri: JWKS_URI,
  cache: true,
  rateLimit: true,
});

function getSigningKey(header: JwtHeader, callback: SigningKeyCallback): void {
  client.getSigningKey(header.kid, (err, key) => {
    if (err) {
      callback(err);
      return;
    }
    callback(null, key?.getPublicKey());
  });
}

function extractBearerToken(authorizationHeader: string | null): string | null {
  if (!authorizationHeader) return null;
  const match = authorizationHeader.match(/^Bearer\s+(.+)$/i);
  return match?.[1]?.trim() || null;
}

/**
 * Verifies an incoming Google Chat webhook request per Google's recommended
 * check: https://developers.google.com/workspace/chat/verify-requests-from-chat
 * — the bearer token is a JWT signed by `chat@system.gserviceaccount.com` using keys
 * published at its own JWKS endpoint (not Google's standard OIDC certs).
 * google-auth-library's verifyIdToken only accepts Google's own OIDC issuers, so it
 * rejects this token's issuer — verifying manually against the Chat service
 * account's JWKS is required instead.
 *
 * Our Chat app connection is configured with "HTTP endpoint URL" as the
 * Authentication Audience, so the `aud` claim is the exact webhook URL rather
 * than the Cloud project number — must match GOOGLE_CHAT_ENDPOINT_URL exactly,
 * including any trailing slash, as configured in the Cloud Console.
 */
export async function verifyGoogleChat(req: Request): Promise<boolean> {
  const token = extractBearerToken(req.headers.get('authorization'));
  if (!token) return false;

  const audience = process.env.GOOGLE_CHAT_ENDPOINT_URL;
  if (!audience) {
    console.error('GOOGLE_CHAT_ENDPOINT_URL is not configured');
    return false;
  }

  return new Promise((resolve) => {
    jwt.verify(
      token,
      getSigningKey,
      {
        algorithms: ['RS256'],
        issuer: CHAT_SERVICE_ACCOUNT_EMAIL,
        audience,
      },
      (err, decoded) => {
        if (err) {
          console.error('Google Chat token verification failed:', err);
          resolve(false);
          return;
        }
        const payload = decoded as jwt.JwtPayload | undefined;
        resolve(payload?.email === CHAT_SERVICE_ACCOUNT_EMAIL);
      }
    );
  });
}
