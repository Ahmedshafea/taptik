import fs from 'node:fs';
import path from 'node:path';

/**
 * Logos are stored as files under data/uploads and served back through
 * /api/media/<file>. No cloud storage, no key: the folder travels with the
 * project like the database does.
 */

export const UPLOAD_DIR = path.join(process.cwd(), 'data', 'uploads');
export const MAX_LOGO_BYTES = 1_500_000;

const EXTENSIONS: Record<string, 'png' | 'jpg'> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
};

export function sniffImageType(bytes: Buffer): 'png' | 'jpg' | null {
  if (bytes.length > 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'png';
  if (bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'jpg';
  return null;
}

/** Saves an uploaded logo and returns the public URL to store in the database. */
export async function saveLogo(file: File, prefix: string): Promise<string> {
  const declared = EXTENSIONS[file.type];
  if (!declared) throw new Error('logo_type');
  if (file.size > MAX_LOGO_BYTES) throw new Error('logo_too_large');

  const bytes = Buffer.from(await file.arrayBuffer());
  const real = sniffImageType(bytes);
  if (!real) throw new Error('logo_type');

  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
  const name = `${prefix.replace(/[^a-zA-Z0-9_-]/g, '')}-${Date.now().toString(36)}.${real}`;
  fs.writeFileSync(path.join(UPLOAD_DIR, name), bytes);
  return `/api/media/${name}`;
}

/** Resolves a stored /api/media URL to a file on disk, refusing anything else. */
export function mediaFile(url: string | null | undefined): string | null {
  if (!url) return null;
  const match = /^\/api\/media\/([a-zA-Z0-9._-]+)$/.exec(url.trim());
  if (!match) return null;
  const file = path.join(UPLOAD_DIR, match[1]);
  if (!file.startsWith(UPLOAD_DIR + path.sep)) return null;
  return fs.existsSync(file) ? file : null;
}

export function safeUploadName(name: string): string | null {
  if (!/^[a-zA-Z0-9._-]+$/.test(name) || name.includes('..')) return null;
  const file = path.join(UPLOAD_DIR, name);
  return fs.existsSync(file) ? file : null;
}

export function uploadContentType(name: string): string {
  if (name.endsWith('.png')) return 'image/png';
  if (name.endsWith('.jpg') || name.endsWith('.jpeg')) return 'image/jpeg';
  return 'application/octet-stream';
}

/** Reads a logo for embedding in a PDF. */
export function logoForPdf(url: string | null | undefined): { bytes: Buffer; type: 'png' | 'jpg' } | null {
  const file = mediaFile(url);
  if (!file) return null;
  const bytes = fs.readFileSync(file);
  const type = sniffImageType(bytes);
  return type ? { bytes, type } : null;
}
