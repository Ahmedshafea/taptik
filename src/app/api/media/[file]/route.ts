import { readMediaByName, uploadContentType } from '@/lib/uploads';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Serves uploaded images from the media_files table. */
export async function GET(_request: Request, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
  const bytes = await readMediaByName(file);
  if (!bytes) return new Response('not found', { status: 404 });

  return new Response(new Uint8Array(bytes), {
    headers: {
      'content-type': uploadContentType(file),
      // names are unique per upload, so a long cache is safe
      'cache-control': 'public, max-age=31536000, immutable',
      'x-content-type-options': 'nosniff',
      // an SVG opened directly can never run script or load anything
      'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox",
    },
  });
}
