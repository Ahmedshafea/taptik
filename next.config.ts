import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';

const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts');

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Hide the dev-mode floating badge so screenshots show only the product UI.
  devIndicators: false,
  // sql.js is loaded from node_modules at runtime (WebAssembly, no native build).
  serverExternalPackages: ['sql.js'],
  // `forbidden()` gives a real 403 for platform-admin-only screens.
  experimental: { authInterrupts: true },
};

export default withNextIntl(nextConfig);
