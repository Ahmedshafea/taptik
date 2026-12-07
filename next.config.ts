import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';

const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts');

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Hide the dev-mode floating badge so screenshots show only the product UI.
  devIndicators: false,
  serverExternalPackages: ['pg'],
  // The poster PDFs read the Arabic font files at runtime; make sure Vercel ships them.
  outputFileTracingIncludes: {
    '/api/programs/[id]/poster': ['./assets/fonts/**'],
  },
  // `forbidden()` gives a real 403 for platform-admin-only screens.
  // Photo uploads go through server actions; Next's default body limit is 1 MB.
  experimental: { authInterrupts: true, serverActions: { bodySizeLimit: '3mb' } },
};

export default withNextIntl(nextConfig);
