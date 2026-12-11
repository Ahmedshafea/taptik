import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { NextIntlClientProvider } from 'next-intl';
import { getLocale, getMessages, getTranslations } from 'next-intl/server';
import { productName, productTagline } from '@/lib/product';
import { StaleBuildGuard } from '@/components/stale-build-guard';
import './globals.css';
import '@fontsource/cairo/400.css';
import '@fontsource/cairo/500.css';
import '@fontsource/cairo/600.css';
import '@fontsource/cairo/700.css';
import '@fontsource/cairo/800.css';

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getLocale();
  return {
    title: await productName(locale),
    description: await productTagline(locale),
    icons: {
      icon: [
        { url: '/brand/taptik-favicon-512.png', sizes: '512x512', type: 'image/png' },
        { url: '/brand/taptik-icon.svg', type: 'image/svg+xml' },
      ],
    },
    openGraph: {
      title: await productName(locale),
      description: await productTagline(locale),
      images: [{ url: '/brand/taptik-wordmark-dark.png', width: 1024, height: 358 }],
    },
  };
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // Reading the request headers renders every page per request. The CSP nonce
  // (src/middleware.ts) is new on every request, and a page built ahead of time
  // would carry scripts without it, which the browser would refuse to run.
  await headers();
  const locale = await getLocale();
  const messages = await getMessages();
  const tCommon = await getTranslations('common');
  const dir = locale === 'ar' ? 'rtl' : 'ltr';

  return (
    <html lang={locale} dir={dir}>
      <head>
        {/* Cairo is bundled with the app (no request to Google at page load). */}
      </head>
      <body>
        <NextIntlClientProvider locale={locale} messages={messages}>
          {children}
          {/* a tab left open across a deployment must not crash on its first click */}
          <StaleBuildGuard message={tCommon('newVersion')} action={tCommon('refreshPage')} />
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
