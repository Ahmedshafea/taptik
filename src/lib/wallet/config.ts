import { envAppUrl } from '@/lib/app-url';
import { getPlatformSetting } from '../repo';

/**
 * Google Wallet is optional. Nothing in the app depends on these values to
 * boot, to run the cashier or to save a program: without them every wallet
 * path is simply off.
 *
 * Environment wins over the platform-admin page, so a deployment can be
 * configured without touching the database, and a shop that runs the zip
 * locally can paste the values into the admin UI instead.
 */
export interface ServiceAccount {
  client_email: string;
  private_key: string;
  project_id?: string;
}

export interface WalletConfig {
  issuerId: string;
  serviceAccount: ServiceAccount;
  source: 'env' | 'platform';
}

export type WalletState =
  | { configured: true; config: WalletConfig }
  | { configured: false; reason: 'missing_issuer' | 'missing_key' | 'bad_key' | 'bad_issuer' };

function parseServiceAccount(raw: string | null): ServiceAccount | null {
  if (!raw) return null;
  const text = raw.trim();
  let json = text;
  if (!text.startsWith('{')) {
    try {
      json = Buffer.from(text, 'base64').toString('utf8');
    } catch {
      return null;
    }
  }
  try {
    const parsed = JSON.parse(json) as ServiceAccount;
    if (!parsed?.client_email || !parsed?.private_key) return null;
    if (!parsed.private_key.includes('BEGIN PRIVATE KEY')) return null;
    return parsed;
  } catch {
    return null;
  }
}

export async function getWalletState(): Promise<WalletState> {
  const envIssuer = (process.env.GOOGLE_WALLET_ISSUER_ID ?? '').trim();
  const envKey = process.env.GOOGLE_WALLET_SA_KEY ?? '';

  const dbIssuer = envIssuer ? null : await getPlatformSetting('google_wallet_issuer_id');
  const dbKey = envKey ? null : await getPlatformSetting('google_wallet_sa_key');

  const issuerId = envIssuer || (dbIssuer ?? '').trim();
  const rawKey = envKey || dbKey || '';
  const source: 'env' | 'platform' = envIssuer || envKey ? 'env' : 'platform';

  if (!issuerId) return { configured: false, reason: 'missing_issuer' };
  if (!/^\d{6,}$/.test(issuerId)) return { configured: false, reason: 'bad_issuer' };
  if (!rawKey) return { configured: false, reason: 'missing_key' };

  const serviceAccount = parseServiceAccount(rawKey);
  if (!serviceAccount) return { configured: false, reason: 'bad_key' };

  return { configured: true, config: { issuerId, serviceAccount, source } };
}

/**
 * The one configurable absolute base. Google has to fetch the images itself,
 * so a localhost value means "no images" rather than a broken pass.
 */
export function appBaseUrl(): string {
  return envAppUrl();
}

export function isPublicBaseUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    const host = parsed.hostname.toLowerCase();
    if (host === 'localhost' || host === '127.0.0.1' || host === '0.0.0.0' || host === '::1') return false;
    if (host.endsWith('.local')) return false;
    if (/^10\./.test(host) || /^192\.168\./.test(host)) return false;
    if (/^172\.(1[6-9]|2\d|3[01])\./.test(host)) return false;
    return true;
  } catch {
    return false;
  }
}

/** Images are only attached when Google can actually reach them. */
export function publicBaseUrl(): string | null {
  const base = appBaseUrl();
  return isPublicBaseUrl(base) ? base : null;
}

/** Platform setting: whether guests see «Add to Google Wallet» ('1') or not (anything else). */
export const WALLET_BUTTON_KEY = 'wallet_button_public';

/**
 * Whether the card page shows «Add to Google Wallet»: Wallet set up, and the platform
 * admin switched the button on (off by default while Google has not approved the issuer).
 * `preview` (?wallet=1 on the card) shows it anyway, for testing.
 */
/**
 * Google Wallet is live for shops and guests: set up, and switched on by the
 * platform admin once Google approved it. Until then nothing outside the admin
 * console mentions the Wallet; loyalty cards work as web cards with notifications.
 */
export async function walletLive(): Promise<boolean> {
  return walletButtonShown(false);
}

export async function walletButtonShown(preview = false): Promise<boolean> {
  if (!(await getWalletState()).configured) return false;
  if (preview) return true;
  const { getPlatformSetting } = await import('../repo');
  return (await getPlatformSetting(WALLET_BUTTON_KEY)) === '1';
}
