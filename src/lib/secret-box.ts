import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

/**
 * Encryption for the secret platform settings (mail password, wallet key, payment
 * secrets) before they are stored in the database.
 *
 * The key comes from SETTINGS_ENCRYPTION_KEY, set on Vercel and never stored in
 * the database, so a copy of the database or a backup does not reveal them. Any
 * string of 32+ characters works; it is turned into a 256-bit key with SHA-256.
 *
 * Without the key the app behaves as before: values are stored as typed. A value
 * that is already encrypted cannot be read without the key, so keep the key: if
 * it is lost, the secrets have to be typed in again in the platform settings.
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

export function isEncrypted(value: string | null | undefined): boolean {
  return typeof value === 'string' && value.startsWith(PREFIX);
}

/** Encrypts when a key is set; otherwise returns the value unchanged. */
export function sealSetting(plain: string): string {
  const key = encryptionKey();
  if (!key || plain === '' || isEncrypted(plain)) return plain;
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
