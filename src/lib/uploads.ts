import { one, run, unscoped } from './db';
import { deleteObject, getObject, putObject, storageConfig } from './media-store';

/**
 * Uploaded images (logos, menu item photos) are kept in Supabase Storage when it
 * is set up (media-store.ts), otherwise in the database table `media_files`, and
 * are served back through /api/media/<name> either way. Pictures uploaded before
 * Storage was set up move there the first time they are read. Uploads are
 * resized and re-encoded as WebP, so each picture takes a few hundred KB at most.
 */

// Uploads are compressed before they are stored, so the cap only has to stay
// under Vercel's 4.5 MB request limit.
export const MAX_LOGO_BYTES = 4_000_000;
/** Header pictures are wide photos, so they get a little more room. */
export const MAX_COVER_BYTES = 4_000_000;

const EXTENSIONS: Record<string, 'png' | 'jpg' | 'webp'> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
};

/**
 * Where the server cannot re-encode pictures (Cloudflare Workers has no
 * sharp), it keeps what the browser already shrank, up to this size. Browsers
 * shrink every picture before upload (src/lib/client-image.ts), so a normal
 * photo arrives at 100-300 KB.
 */
const MAX_STORED_AS_IS_BYTES = 1_500_000;

export function sniffImageType(bytes: Buffer): 'png' | 'jpg' | 'webp' | null {
  if (bytes.length > 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'png';
  if (bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'jpg';
  if (
    bytes.length > 12 &&
    bytes.toString('ascii', 0, 4) === 'RIFF' &&
    bytes.toString('ascii', 8, 12) === 'WEBP'
  ) {
    return 'webp';
  }
  return null;
}

/** Saves an uploaded image and returns the public URL to store in the database. */
export async function saveLogo(file: File, prefix: string, maxBytes = MAX_LOGO_BYTES): Promise<string> {
  const declared = EXTENSIONS[file.type];
  if (!declared) throw new Error('logo_type');
  if (file.size > maxBytes) throw new Error('logo_too_large');

  const bytes = Buffer.from(await file.arrayBuffer());
  const real = sniffImageType(bytes);
  if (!real) throw new Error('logo_type');

  const compressed = await compressImage(bytes, prefix === 'cover' ? 1600 : 1000);
  let stored: Buffer;
  let extension: string;
  if (compressed) {
    stored = compressed;
    extension = 'webp';
  } else {
    if (bytes.length > MAX_STORED_AS_IS_BYTES) throw new Error('logo_too_large');
    stored = bytes;
    extension = real;
  }
  const name = `${prefix.replace(/[^a-zA-Z0-9_-]/g, '')}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}.${extension}`;
  const storage = storageConfig();
  if (storage) await putObject(storage, name, stored, uploadContentType(name));
  else await run('insert into media_files (name, content_type, bytes) values (?, ?, ?)', [name, uploadContentType(name), stored]);
  return `/api/media/${name}`;
}

/** True on Cloudflare Workers, where native modules such as sharp cannot load. */
function onWorkers(): boolean {
  return typeof navigator !== 'undefined' && navigator.userAgent === 'Cloudflare-Workers';
}

/**
 * Re-encodes an upload where sharp is available (Node hosts): at most
 * `maxSide` pixels on its long side, WebP at quality 80 (transparency kept).
 * Images larger than 40 megapixels are refused rather than decoded. Returns
 * null where sharp cannot run; the caller then keeps the browser's copy.
 */
async function compressImage(bytes: Buffer, maxSide: number): Promise<Buffer | null> {
  if (onWorkers()) return null;
  let sharp: typeof import('sharp').default;
  try {
    sharp = (await import('sharp')).default;
  } catch {
    return null;
  }
  try {
    return await sharp(bytes, { limitInputPixels: 40_000_000 })
      .rotate() // honour the phone's orientation flag before it is dropped
      .resize({ width: maxSide, height: maxSide, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 80 })
      .toBuffer();
  } catch {
    throw new Error('logo_type');
  }
}

/**
 * Deletes an uploaded image once nothing points at it any more (called after
 * a picture is replaced or removed). It is kept if any logo, menu photo, cover
 * or platform setting still mentions it, so shared pictures are never lost.
 * Failures are ignored: an orphan picture costs a little space, nothing else.
 */
export async function releaseMedia(url: string | null | undefined): Promise<void> {
  const name = nameFromUrl(url?.split('?')[0]);
  if (!name) return;
  const pattern = `%${name}%`;
  try {
    // a picture can be shared between shops, so every shop's rows are checked
    const used = await unscoped(() =>
      one<{ used: boolean }>(
        `select (exists (select 1 from merchants where logo_url like ? or app_settings like ?)
              or exists (select 1 from programs where logo_url like ?)
              or exists (select 1 from menu_items where image_url like ?)
              or exists (select 1 from platform_settings where value like ?)) as used`,
        [pattern, pattern, pattern, pattern, pattern]
      )
    );
    if (used?.used) return;
    await unscoped(() => run('delete from media_files where name = ?', [name]));
    const storage = storageConfig();
    if (storage) await deleteObject(storage, name);
  } catch (error) {
    console.warn('[media] could not release', name, (error as Error).message);
  }
}

function nameFromUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  const match = /^\/api\/media\/([a-zA-Z0-9._-]+)$/.exec(url.trim());
  return match && !match[1]!.includes('..') ? match[1]! : null;
}

/** The stored bytes for a /api/media URL, or null. */
export async function readMedia(url: string | null | undefined): Promise<Buffer | null> {
  const name = nameFromUrl(url);
  return name ? readMediaByName(name) : null;
}

export async function readMediaByName(name: string): Promise<Buffer | null> {
  if (!/^[a-zA-Z0-9._-]+$/.test(name) || name.includes('..')) return null;
  const storage = storageConfig();
  if (storage) {
    const stored = await getObject(storage, name);
    if (stored) return stored;
  }
  const row = await unscoped(() => one<{ bytes: Buffer }>('select bytes from media_files where name = ?', [name]));
  if (!row) return null;
  const bytes = Buffer.from(row.bytes);
  // uploaded before Storage was set up: move it there, then free the database row
  if (storage) {
    try {
      await putObject(storage, name, bytes, uploadContentType(name));
      await unscoped(() => run('delete from media_files where name = ?', [name]));
    } catch (error) {
      console.warn('[media] could not move to storage', name, (error as Error).message);
    }
  }
  return bytes;
}

export function uploadContentType(name: string): string {
  if (name.endsWith('.png')) return 'image/png';
  if (name.endsWith('.jpg') || name.endsWith('.jpeg')) return 'image/jpeg';
  if (name.endsWith('.webp')) return 'image/webp';
  // drawings that ship with the demo menu; uploads are still PNG/JPEG only
  if (name.endsWith('.svg')) return 'image/svg+xml';
  return 'application/octet-stream';
}

/** Reads a logo for embedding in a PDF. */
export async function logoForPdf(url: string | null | undefined): Promise<{ bytes: Buffer; type: 'png' | 'jpg' } | null> {
  const bytes = await readMedia(url);
  if (!bytes) return null;
  const type = sniffImageType(bytes);
  return type === 'png' || type === 'jpg' ? { bytes, type } : null;
}
