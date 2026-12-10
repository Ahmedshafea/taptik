import { randomBytes, scrypt, timingSafeEqual, type ScryptOptions } from 'node:crypto';

/**
 * Password hashing with scrypt from Node's standard library: no native module,
 * no build tools on Windows. Stored as scrypt$N$salt$hash.
 *
 * The async form runs on Node's worker threads, so a burst of sign-ins does not
 * stall every other request on the same server while the hash is worked out.
 */
const N = 16384;
const KEYLEN = 64;

function scryptAsync(password: string, salt: string, keylen: number, options: ScryptOptions): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, keylen, options, (error, key) => (error ? reject(error) : resolve(key)));
  });
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16).toString('hex');
  const hash = (await scryptAsync(password, salt, KEYLEN, { N, r: 8, p: 1 })).toString('hex');
  return `scrypt$${N}$${salt}$${hash}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split('$');
  if (parts.length !== 4 || parts[0] !== 'scrypt') return false;

  const n = Number(parts[1]);
  const salt = parts[2];
  const expected = Buffer.from(parts[3], 'hex');
  if (!Number.isFinite(n) || expected.length === 0) return false;
  const actual = await scryptAsync(password, salt, expected.length, { N: n, r: 8, p: 1 });
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export function newToken() {
  return randomBytes(32).toString('hex');
}
