/**
 * The deployment's own public address on Vercel, or null elsewhere. Used as a
 * fallback when no app URL is configured, so links and QR codes work before a
 * custom domain is set. Production uses the stable production domain.
 */
export function vercelBaseUrl(): string | null {
  const host =
    process.env.VERCEL_ENV === 'production'
      ? process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.VERCEL_URL
      : process.env.VERCEL_BRANCH_URL || process.env.VERCEL_URL;
  return host ? `https://${host}` : null;
}

/**
 * The address to put in a link a guest receives: the configured app URL when
 * there is one, otherwise the deployment's own Vercel address.
 */
export function publicAppUrl(): string {
  const configured = (process.env.NEXT_PUBLIC_APP_URL || process.env.APP_URL || '').trim();
  if (configured) return configured.replace(/\/+$/, '');
  return (vercelBaseUrl() || 'http://localhost:3000').replace(/\/+$/, '');
}
