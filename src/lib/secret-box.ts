import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

/**
 * Encryption for the secret platform settings (mail password, wallet key, payment
 * secrets) before they are stored in the database.
 *
 * The key comes from SETTINGS_ENCRYPTION_KEY, set on Vercel and never stored in
 * the database, so a copy of the database or a backup does not reveal them. Any
 * string of 32+ characters works; it is turned into a 256-bit key with SHA-256.
 *
 * On a deployed copy (any Vercel deployment, or REQUIRE_SETTINGS_ENCRYPTION=1) a
 * secret is never stored without the key: the save fails instead. Only a local
 * copy stores secrets as typed when no key is set. A value that is already
 * encrypted cannot be read without the key, so keep the key: if it is lost, the
 * secrets have to be typed in again in the platform settings.
 *
 * Stored form: enc:v1:<iv>:<tag>:<ciphertext>, each part base64url (AES-256-GCM).
 */

const PREFIX = 'enc:v1:';

/** Settings that are always secret, whatever their is_secret flag says. */
export const SECRET_SETTING_KEYS = new Set([
  'smtp_pass',
  'google_wallet_sa_key',
  'paymob_api_key',
  'paymob_secret_key',
  'paymob_hmac_secret',
  'paymob_test_hmac_secret',
  'brevo_api_key',
  'resend_api_key',
]);

export function isSecretSetting(key: string, flagged = false): boolean {
  return flagged || SECRET_SETTING_KEYS.has(key);
}

let cachedKey: { raw: string; key: Buffer } | null = null;

function encryptionKey(): Buffer | null {
  const raw = (process.env.SETTINGS_ENCRYPTION_KEY ?? '').trim();
  if (raw.length < 32) return null;
  if (cachedKey?.raw !== raw) cachedKey = { raw, key: createHash('sha256').update(raw).digest() };
  return cachedKey.key;
}

export function canEncryptSettings(): boolean {
  return encryptionKey() !== null;
}

/** A deployed copy must encrypt secrets; only a local copy may keep them as typed. */
export function settingsEncryptionRequired(): boolean {
  return Boolean(process.env.VERCEL_ENV) || process.env.REQUIRE_SETTINGS_ENCRYPTION === '1';
}

export class SettingsKeyMissingError extends Error {
  constructor() {
    super('SETTINGS_ENCRYPTION_KEY is not set: secrets are not stored unencrypted on a deployed copy');
    this.name = 'SettingsKeyMissingError';
  }
}

export function isEncrypted(value: string | null | undefined): boolean {
  return typeof value === 'string' && value.startsWith(PREFIX);
}

/**
 * Encrypts with the key. Without one, a local copy returns the value unchanged and
 * a deployed copy refuses (SettingsKeyMissingError), so no secret lands in the
 * database as typed.
 */
export function sealSetting(plain: string): string {
  if (plain === '' || isEncrypted(plain)) return plain;
  const key = encryptionKey();
  if (!key) {
    if (settingsEncryptionRequired()) throw new SettingsKeyMissingError();
    return plain;
  }
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const body = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return `${PREFIX}${iv.toString('base64url')}:${cipher.getAuthTag().toString('base64url')}:${body.toString('base64url')}`;
}

let warnedMissingKey = false;

/** Plain values pass through; an encrypted one is decrypted, or null if it cannot be. */
export function openSetting(stored: string | null): string | null {
  if (stored === null || !isEncrypted(stored)) return stored;
  const key = encryptionKey();
  if (!key) {
    if (!warnedMissingKey) {
      warnedMissingKey = true;
      console.warn('[settings] an encrypted setting is stored but SETTINGS_ENCRYPTION_KEY is not set');
    }
    return null;
  }
  try {
    const [iv, tag, body] = stored.slice(PREFIX.length).split(':');
    const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(iv ?? '', 'base64url'));
    decipher.setAuthTag(Buffer.from(tag ?? '', 'base64url'));
    return Buffer.concat([decipher.update(Buffer.from(body ?? '', 'base64url')), decipher.final()]).toString('utf8');
  } catch {
    console.warn('[settings] a stored secret could not be decrypted (wrong SETTINGS_ENCRYPTION_KEY?)');
    return null;
  }
}
