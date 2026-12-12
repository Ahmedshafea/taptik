'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { reverseTransactionAction } from '@/app/(app)/log/actions';

/** Two taps on purpose: the first asks, the second takes the operation back. */
export function ReverseButton({ id, back }: { id: string; back: string }) {
  const t = useTranslations('log');
  const [asking, setAsking] = useState(false);
  if (!asking) {
    return (
      <button
        type="button"
        data-testid="reverse-open"
        onClick={() => setAsking(true)}
        className="text-xs font-medium text-red-700 underline-offset-2 hover:underline"
      >
        {t('reverse')}
      </button>
    );
  }
  return (
    <form action={reverseTransactionAction} className="flex flex-wrap items-center gap-2 text-xs">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="back" value={back} />
      <span className="text-muted-foreground">{t('reverseConfirm')}</span>
      <button type="submit" data-testid="reverse-confirm" className="rounded-md bg-red-600 px-2 py-1 font-medium text-white">
        {t('reverseYes')}
      </button>
      <button type="button" onClick={() => setAsking(false)} className="text-muted-foreground">
        ✕
      </button>
    </form>
  );
}
