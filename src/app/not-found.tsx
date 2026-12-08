import Link from 'next/link';
import { getTranslations } from 'next-intl/server';

export default async function NotFound() {
  const t = await getTranslations('notFound');
  return (
    <main className="grid min-h-[70vh] place-items-center px-6 text-center">
      <div className="max-w-sm space-y-3">
        <p className="text-5xl font-black text-muted-foreground/40" dir="ltr">404</p>
        <h1 className="text-xl font-bold">{t('title')}</h1>
        <p className="text-sm text-muted-foreground">{t('body')}</p>
        <Link href="/" className="inline-flex h-9 items-center rounded-lg border px-4 text-sm font-medium hover:bg-muted">
          {t('home')}
        </Link>
      </div>
    </main>
  );
}
