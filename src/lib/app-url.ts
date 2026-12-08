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
