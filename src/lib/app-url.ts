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
 * The site's public address from the environment, the one rule every link uses:
 * NEXT_PUBLIC_APP_URL, else APP_BASE_URL, else APP_URL, else the deployment's own
 * Vercel address, else localhost. Without a trailing slash.
 * Where the platform admin's «app_url» setting may override it, use getAppBaseUrl()
 * (repo/join.ts), which falls back to this.
 */
export function envAppUrl(): string {
  const configured = (process.env.NEXT_PUBLIC_APP_URL || process.env.APP_BASE_URL || process.env.APP_URL || '').trim();
  return (configured || vercelBaseUrl() || 'http://localhost:3000').replace(/\/+$/, '');
}

/** The address to put in a link a guest receives (see envAppUrl). */
export function publicAppUrl(): string {
  return envAppUrl();
}
