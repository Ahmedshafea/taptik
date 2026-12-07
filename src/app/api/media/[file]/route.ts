import fs from 'node:fs';
import { safeUploadName, uploadContentType } from '@/lib/uploads';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Serves uploaded logos from data/uploads. */
export async function GET(_request: Request, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
  const path = safeUploadName(file);
  if (!path) return new Response('not found', { status: 404 });

  const bytes = fs.readFileSync(path);
  return new Response(new Uint8Array(bytes), {
    headers: {
      'content-type': uploadContentType(file),
      'cache-control': 'public, max-age=3600',
      'x-content-type-options': 'nosniff',
    },
  });
}
