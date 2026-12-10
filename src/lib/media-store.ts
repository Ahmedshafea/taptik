/**
 * Where uploaded pictures live: a private Supabase Storage bucket, so they do not
 * fill the 500 MB database (audit STOR-01). The app still serves them through
 * /api/media/<name>, with Vercel's CDN in front, so stored URLs never change.
 *
 * Needs SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY on the server (the key never
 * reaches a browser). Without them (local runs, CI) pictures stay in the
 * media_files table, as before.
 */

const BUCKET = 'media';
const TIMEOUT_MS = 10_000;

type StorageConfig = { base: string; key: string };

export function storageConfig(): StorageConfig | null {
  const url = (process.env.SUPABASE_URL ?? '').trim().replace(/\/+$/, '');
  const key = (process.env.SUPABASE_SERVICE_ROLE_KEY ?? '').trim();
  return url && key ? { base: `${url}/storage/v1`, key } : null;
}

function headers(config: StorageConfig, extra: Record<string, string> = {}): Record<string, string> {
  return { authorization: `Bearer ${config.key}`, apikey: config.key, ...extra };
}

/** Object names are the upload names (letters, digits, . _ -), checked by the caller. */
function objectUrl(config: StorageConfig, name: string): string {
  return `${config.base}/object/${BUCKET}/${encodeURIComponent(name)}`;
}

export async function putObject(config: StorageConfig, name: string, bytes: Buffer, contentType: string): Promise<void> {
  const res = await fetch(objectUrl(config, name), {
    method: 'POST',
    headers: headers(config, { 'content-type': contentType, 'cache-control': 'max-age=31536000', 'x-upsert': 'true' }),
    body: new Uint8Array(bytes),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`storage upload failed (${res.status}): ${(await res.text()).slice(0, 200)}`);
}

/** The object's bytes, or null when it is not in the bucket. */
export async function getObject(config: StorageConfig, name: string): Promise<Buffer | null> {
  const res = await fetch(objectUrl(config, name), {
    headers: headers(config),
    signal: AbortSignal.timeout(TIMEOUT_MS),
    cache: 'no-store',
  });
  if (res.status === 400 || res.status === 404) return null;
  if (!res.ok) throw new Error(`storage read failed (${res.status})`);
  return Buffer.from(await res.arrayBuffer());
}

export async function deleteObject(config: StorageConfig, name: string): Promise<void> {
  const res = await fetch(`${config.base}/object/${BUCKET}`, {
    method: 'DELETE',
    headers: headers(config, { 'content-type': 'application/json' }),
    body: JSON.stringify({ prefixes: [name] }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok && res.status !== 404) throw new Error(`storage delete failed (${res.status})`);
}
