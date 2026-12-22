import { OAuth2Client } from 'google-auth-library';
import { GOOGLE_CLIENT_ID } from './googleClientId';

// SERVER ONLY. Never trust an email the browser sends: anyone can type any email into a
// request. Google's ID token is signed with Google's private key, so it can't be faked.

export interface GoogleUser {
  email: string;
  name: string;
  googleId: string;
}

const client = new OAuth2Client();

/**
 * Returns the signed-in user, or null if the token is missing, fake, expired or not for Waylo.
 * Throws only if Google's public keys can't be downloaded (our problem, not a bad token).
 */
export async function verifyGoogleToken(token: unknown, auth: OAuth2Client = client): Promise<GoogleUser | null> {
  if (typeof token !== 'string' || token.length === 0 || token.length > 5000) return null;

  // Download (and cache) Google's public keys first, so a network failure is not mistaken for a bad token.
  await auth.getFederatedSignonCertsAsync();

  try {
    // Checks the signature, the expiry, that Google issued it, and that it was made for OUR client ID.
    const ticket = await auth.verifyIdToken({ idToken: token, audience: GOOGLE_CLIENT_ID });
    const p = ticket.getPayload();
    if (!p?.email || !p.email_verified) return null;
    return { email: p.email.trim().toLowerCase(), name: (p.name ?? '').trim().slice(0, 120), googleId: p.sub };
  } catch {
    return null;
  }
}
