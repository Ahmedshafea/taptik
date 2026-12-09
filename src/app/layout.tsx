import type { Metadata } from 'next';
import { NextIntlClientProvider } from 'next-intl';
import { getLocale, getMessages } from 'next-intl/server';
import { productName, productTagline } from '@/lib/product';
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
  const locale = await getLocale();
  const messages = await getMessages();
  const dir = locale === 'ar' ? 'rtl' : 'ltr';

  return (
    <html lang={locale} dir={dir}>
      <head>
        {/* Cairo is bundled with the app (no request to Google at page load). */}
      </head>
      <body>
        <NextIntlClientProvider locale={locale} messages={messages}>
          {children}
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
