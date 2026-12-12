import { createHash, randomBytes } from 'node:crypto';
import { getPlatformSetting } from './repo';
import { publicAppUrl } from './app-url';

/**
 * Sign in with Google (OpenID Connect, authorization code with PKCE).
 *
 * The client id and secret are set by the platform admin (Settings → Security),
 * or come from GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET. The ID token is taken
 * straight from Google's token endpoint over TLS with the client secret, which is
 * how OpenID Connect lets a server trust it without checking its signature; its
 * audience, issuer, expiry, nonce and verified email are still checked here.
 */

/** Holds one sign-in attempt (state, PKCE verifier, nonce) for ten minutes. */
export const GOOGLE_COOKIE = 'g_oauth';

const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const ISSUERS = new Set(['https://accounts.google.com', 'accounts.google.com']);

/** The end-to-end tests stand in a local token server; nothing else may move these. */
function endpoints() {
  const test = process.env.E2E_SCOPE_PROBE === '1';
  return {
    auth: (test && process.env.GOOGLE_AUTH_URL) || AUTH_URL,
    token: (test && process.env.GOOGLE_TOKEN_URL) || TOKEN_URL,
  };
}

export type GoogleConfig = { clientId: string; clientSecret: string };

export async function googleConfig(): Promise<GoogleConfig | null> {
  const clientId = ((await getPlatformSetting('google_client_id')) || process.env.GOOGLE_CLIENT_ID || '').trim();
  const clientSecret = ((await getPlatformSetting('google_client_secret')) || process.env.GOOGLE_CLIENT_SECRET || '').trim();
  return clientId && clientSecret ? { clientId, clientSecret } : null;
}

/** The address Google sends people back to; it must be listed on the OAuth client. */
export function googleRedirectUri(): string {
  return `${publicAppUrl()}/api/auth/google/callback`;
}

const b64url = (buffer: Buffer) => buffer.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

/** One sign-in attempt: what is kept in the cookie, and where to send the browser. */
export function startGoogle(config: GoogleConfig) {
  const state = b64url(randomBytes(24));
  const nonce = b64url(randomBytes(24));
  const verifier = b64url(randomBytes(48));
  const challenge = b64url(createHash('sha256').update(verifier).digest());
  const params = new URLSearchParams({
    client_id: config.clientId,
    redirect_uri: googleRedirectUri(),
    response_type: 'code',
    scope: 'openid email profile',
    state,
    nonce,
    code_challenge: challenge,
    code_challenge_method: 'S256',
    prompt: 'select_account',
  });
  return { state, nonce, verifier, url: `${endpoints().auth}?${params}` };
}

export type GoogleProfile = { sub: string; email: string; name: string | null };

export class GoogleAuthError extends Error {}

function claimsOf(idToken: string): Record<string, unknown> {
  const part = idToken.split('.')[1];
  if (!part) throw new GoogleAuthError('bad_token');
  try {
    return JSON.parse(Buffer.from(part, 'base64url').toString('utf8')) as Record<string, unknown>;
  } catch {
    throw new GoogleAuthError('bad_token');
  }
}

/** Trades the code for the person's Google id, verified address and name. */
export async function finishGoogle(config: GoogleConfig, code: string, verifier: string, nonce: string): Promise<GoogleProfile> {
  let response: Response;
  try {
    response = await fetch(endpoints().token, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: config.clientId,
        client_secret: config.clientSecret,
        redirect_uri: googleRedirectUri(),
        grant_type: 'authorization_code',
        code_verifier: verifier,
      }),
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    throw new GoogleAuthError('network');
  }
  if (!response.ok) throw new GoogleAuthError(`token_${response.status}`);
  const body = (await response.json().catch(() => ({}))) as { id_token?: string };
  if (!body.id_token) throw new GoogleAuthError('no_id_token');

  const claims = claimsOf(body.id_token);
  if (claims.aud !== config.clientId) throw new GoogleAuthError('wrong_audience');
  if (!ISSUERS.has(String(claims.iss))) throw new GoogleAuthError('wrong_issuer');
  if (typeof claims.exp !== 'number' || claims.exp * 1000 < Date.now()) throw new GoogleAuthError('expired');
  if (claims.nonce !== nonce) throw new GoogleAuthError('wrong_nonce');
  // an address Google has not verified proves nothing about who is signing in
  if (claims.email_verified !== true || typeof claims.email !== 'string') throw new GoogleAuthError('unverified');
  const sub = String(claims.sub ?? '');
  if (!/^[0-9A-Za-z_-]{1,255}$/.test(sub)) throw new GoogleAuthError('bad_sub');

  const name = typeof claims.name === 'string' && claims.name.trim() ? claims.name.trim().slice(0, 120) : null;
  return { sub, email: claims.email.trim().toLowerCase(), name };
}
