import { readMediaByName, uploadContentType } from '@/lib/uploads';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Serves uploaded images from Supabase Storage, or the media_files table (uploads.ts). */
export async function GET(_request: Request, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
  const bytes = await readMediaByName(file);
  if (!bytes) return new Response('not found', { status: 404 });

  return new Response(new Uint8Array(bytes), {
    headers: {
      'content-type': uploadContentType(file),
      // names are unique per upload, so a long cache is safe. s-maxage lets Vercel's
      // CDN keep a copy too, so a repeat request never reaches this function or the
      // database; a week there means a deleted image stops being served within days.
      'cache-control': 'public, max-age=31536000, s-maxage=604800, immutable',
      'x-content-type-options': 'nosniff',
      // an SVG opened directly can never run script or load anything
      'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox",
    },
  });
}
