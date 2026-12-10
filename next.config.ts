import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';
import { withSentryConfig } from '@sentry/nextjs/config';

const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts');

// Security headers on every response. The policy allows only this site's own
// scripts, styles, fonts and images. 'unsafe-inline' is needed for the scripts
// Next.js writes into the page and for style attributes; the dev server also
// needs 'unsafe-eval', so the policy is only sent by the production build.
// Form posts may go to Paymob (subscription payment redirect).
const csp = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "media-src 'self' data:",
  "worker-src 'self'",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self' https://*.paymob.com",
  "frame-ancestors 'none'",
].join('; ');

const securityHeaders = [
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  // the cashier screen scans QR codes with the camera; nothing else needs devices
  { key: 'Permissions-Policy', value: 'camera=(self), microphone=(), geolocation=(), payment=(), usb=()' },
  ...(process.env.NODE_ENV === 'production' ? [{ key: 'Content-Security-Policy', value: csp }] : []),
];

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  async headers() {
    return [{ source: '/:path*', headers: securityHeaders }];
  },
  // Hide the dev-mode floating badge so screenshots show only the product UI.
  devIndicators: false,
  serverExternalPackages: ['pg', 'sharp'],
  // The poster PDFs read the Arabic font files at runtime; make sure Vercel ships them.
  outputFileTracingIncludes: {
    '/api/programs/[id]/poster': ['./assets/fonts/**'],
  },
  // `forbidden()` gives a real 403 for platform-admin-only screens.
  // Photo uploads go through server actions; Next's default body limit is 1 MB.
  experimental: { authInterrupts: true, serverActions: { bodySizeLimit: '4.5mb' } },
};

export default withSentryConfig(withNextIntl(nextConfig), {
  org: 'ams-va-services',
  project: 'taptik',
  sentryUrl: 'https://de.sentry.io/',
  // readable stack traces need SENTRY_AUTH_TOKEN on Vercel; without it the upload is skipped
  authToken: process.env.SENTRY_AUTH_TOKEN,
  silent: !process.env.CI,
  widenClientFileUpload: true,
  // the uploaded source maps are not served to browsers
  sourcemaps: { deleteSourcemapsAfterUpload: true },
  telemetry: false,
});
