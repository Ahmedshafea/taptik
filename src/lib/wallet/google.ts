import { signJwtRs256 } from './jwt';
import type { WalletConfig } from './config';

/**
 * The Google Wallet REST API, called with the service account itself: a JWT
 * bearer grant for an access token, then plain REST calls.
 *   https://developers.google.com/wallet/generic/getting-started/auth/rest
 *   https://developers.google.com/wallet/reference/rest/v1/loyaltyclass/insert
 *   https://developers.google.com/wallet/reference/rest/v1/loyaltyobject/patch
 */
const SCOPE = 'https://www.googleapis.com/auth/wallet_object.issuer';

function tokenUrl(): string {
  return process.env.GOOGLE_WALLET_TOKEN_URL || 'https://oauth2.googleapis.com/token';
}

function apiBase(): string {
  return (process.env.GOOGLE_WALLET_API_BASE || 'https://walletobjects.googleapis.com/walletobjects/v1').replace(/\/+$/, '');
}

export class WalletApiError extends Error {
  status: number;
  body: string;
  constructor(message: string, status = 0, body = '') {
    super(message);
    this.name = 'WalletApiError';
    this.status = status;
    this.body = body;
  }
}

interface CachedToken {
  token: string;
  expiresAt: number;
}
const tokenCache = new Map<string, CachedToken>();

export function resetTokenCache() {
  tokenCache.clear();
}

export async function getAccessToken(config: WalletConfig): Promise<string> {
  const key = config.serviceAccount.client_email;
  const cached = tokenCache.get(key);
  if (cached && cached.expiresAt > Date.now() + 30_000) return cached.token;

  const iat = Math.floor(Date.now() / 1000);
  const assertion = signJwtRs256(
    {
      iss: config.serviceAccount.client_email,
      scope: SCOPE,
      aud: tokenUrl(),
      iat,
      exp: iat + 3600,
    },
    config.serviceAccount.private_key
  );

  const body = new URLSearchParams({
    grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
    assertion,
  });

  let response: Response;
  try {
    response = await fetch(tokenUrl(), {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
      signal: AbortSignal.timeout(10_000),
    });
  } catch (error) {
    throw new WalletApiError(`token request failed: ${(error as Error).message}`);
  }

  const text = await response.text();
  if (!response.ok) {
    throw new WalletApiError(`token request rejected (${response.status})`, response.status, text.slice(0, 500));
  }

  let parsed: { access_token?: string; expires_in?: number };
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new WalletApiError('token response was not JSON', response.status, text.slice(0, 200));
  }
  if (!parsed.access_token) throw new WalletApiError('token response had no access_token', response.status, text.slice(0, 200));

  tokenCache.set(key, {
    token: parsed.access_token,
    expiresAt: Date.now() + Math.max(60, (parsed.expires_in ?? 3600) - 60) * 1000,
  });
  return parsed.access_token;
}

async function request(
  config: WalletConfig,
  method: string,
  path: string,
  body?: unknown
): Promise<Record<string, unknown>> {
  const token = await getAccessToken(config);
  const url = `${apiBase()}${path}`;

  let response: Response;
  try {
    response = await fetch(url, {
      method,
      headers: {
        authorization: `Bearer ${token}`,
        'content-type': 'application/json',
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(10_000),
    });
  } catch (error) {
    throw new WalletApiError(`${method} ${path} failed: ${(error as Error).message}`);
  }

  const text = await response.text();
  if (!response.ok) {
    // Google's own reason (error.message in its JSON) makes a refused call fixable from the admin screen
    let reason = '';
    try {
      reason = String((JSON.parse(text) as { error?: { message?: string } }).error?.message ?? '');
    } catch {
      reason = '';
    }
    throw new WalletApiError(
      `${method} ${path} rejected (${response.status})${reason ? `: ${reason.slice(0, 200)}` : ''}`,
      response.status,
      text.slice(0, 800)
    );
  }
  try {
    return text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export function insertClass(config: WalletConfig, body: Record<string, unknown>) {
  return request(config, 'POST', '/loyaltyClass', body);
}

export function patchClass(config: WalletConfig, classId: string, body: Record<string, unknown>) {
  return request(config, 'PATCH', `/loyaltyClass/${encodeURIComponent(classId)}`, body);
}

export function getClass(config: WalletConfig, classId: string) {
  return request(config, 'GET', `/loyaltyClass/${encodeURIComponent(classId)}`);
}

export function insertObject(config: WalletConfig, body: Record<string, unknown>) {
  return request(config, 'POST', '/loyaltyObject', body);
}

export function patchObject(config: WalletConfig, objectId: string, body: Record<string, unknown>) {
  return request(config, 'PATCH', `/loyaltyObject/${encodeURIComponent(objectId)}`, body);
}

export function getObject(config: WalletConfig, objectId: string) {
  return request(config, 'GET', `/loyaltyObject/${encodeURIComponent(objectId)}`);
}

/** https://developers.google.com/wallet/reference/rest/v1/loyaltyobject/addmessage */
export function addMessage(config: WalletConfig, objectId: string, message: Record<string, unknown>) {
  return request(config, 'POST', `/loyaltyObject/${encodeURIComponent(objectId)}/addMessage`, { message });
}
