import { one, run } from './db';

/**
 * Uploaded images (logos, menu item photos) are kept in the database table
 * `media_files` and served back through /api/media/<name>. Serverless hosts
 * such as Vercel have no lasting disk. Uploads are resized and re-encoded as
 * WebP before they are stored, so each picture takes a few hundred KB at most.
 */

// Uploads are compressed before they are stored, so the cap only has to stay
// under Vercel's 4.5 MB request limit.
export const MAX_LOGO_BYTES = 4_000_000;
/** Header pictures are wide photos, so they get a little more room. */
export const MAX_COVER_BYTES = 4_000_000;

const EXTENSIONS: Record<string, 'png' | 'jpg'> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
};

export function sniffImageType(bytes: Buffer): 'png' | 'jpg' | null {
  if (bytes.length > 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'png';
  if (bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'jpg';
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

  const stored = await compressImage(bytes, prefix === 'cover' ? 1600 : 1000);
  const name = `${prefix.replace(/[^a-zA-Z0-9_-]/g, '')}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}.webp`;
  await run('insert into media_files (name, content_type, bytes) values (?, ?, ?)', [name, uploadContentType(name), stored]);
  return `/api/media/${name}`;
}

/**
 * Every upload is re-encoded before it is stored: at most `maxSide` pixels on
 * its long side, WebP at quality 80 (transparency kept). A 2.5 MB phone photo
 * comes out around 100-250 KB, so pictures can't fill the database. Images
 * larger than 40 megapixels are refused rather than decoded.
 */
async function compressImage(bytes: Buffer, maxSide: number): Promise<Buffer> {
  const sharp = (await import('sharp')).default;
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
  await run(
    `delete from media_files where name = ?
       and not exists (select 1 from merchants where logo_url like ? or app_settings like ?)
       and not exists (select 1 from programs where logo_url like ?)
       and not exists (select 1 from menu_items where image_url like ?)
       and not exists (select 1 from platform_settings where value like ?)`,
    [name, pattern, pattern, pattern, pattern, pattern]
  ).catch(() => undefined);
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
  const row = await one<{ bytes: Buffer }>('select bytes from media_files where name = ?', [name]);
  return row ? Buffer.from(row.bytes) : null;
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
  return type ? { bytes, type } : null;
}
