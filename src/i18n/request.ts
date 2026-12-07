import { getRequestConfig } from 'next-intl/server';
import { cookies } from 'next/headers';
import ar from './messages/ar.json';
import en from './messages/en.json';

export const locales = ['ar', 'en'] as const;
export type AppLocale = (typeof locales)[number];
export const defaultLocale: AppLocale = 'ar';
export const LOCALE_COOKIE = 'NEXT_LOCALE';

export default getRequestConfig(async () => {
  const store = await cookies();
  const cookieLocale = store.get(LOCALE_COOKIE)?.value;
  const locale: AppLocale = cookieLocale === 'en' ? 'en' : 'ar';

  return {
    locale,
    messages: locale === 'en' ? en : ar,
    timeZone: 'Asia/Riyadh',
  };
});
