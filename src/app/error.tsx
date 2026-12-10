'use client';

import { useEffect } from 'react';
import { reportClientError } from '@/lib/report-client-error';
import Link from 'next/link';
import { useTranslations } from 'next-intl';

/** Shown in place of a page that failed to render, instead of Next's default screen. */
export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const t = useTranslations('errorPage');

  useEffect(() => {
    // the digest matches the line in the server logs
    console.error('page error', error.digest ?? '', error);
    reportClientError(error, 'error-boundary');
  }, [error]);

  return (
    <main className="grid min-h-[70vh] place-items-center px-6 text-center" data-testid="error-page">
      <div className="max-w-sm space-y-3">
        <h1 className="text-xl font-bold">{t('title')}</h1>
        <p className="text-sm text-muted-foreground">{t('body')}</p>
        <div className="flex justify-center gap-2">
          <button
            type="button"
            onClick={reset}
            className="inline-flex h-9 items-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground"
          >
            {t('retry')}
          </button>
          <Link href="/" className="inline-flex h-9 items-center rounded-lg border px-4 text-sm font-medium hover:bg-muted">
            {t('home')}
          </Link>
        </div>
        {error.digest ? (
          <p className="text-xs text-muted-foreground/70" dir="ltr">
            {error.digest}
          </p>
        ) : null}
      </div>
    </main>
  );
}
