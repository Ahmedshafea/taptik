'use client';

import { useActionState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { phonePlaceholder } from '@/lib/phone';
import { joinAction, type JoinState } from './actions';

export function JoinForm({ slug, country }: { slug: string; country: string | null }) {
  const t = useTranslations('join');
  const tErrors = useTranslations('errors');
  const [state, formAction, pending] = useActionState<JoinState, FormData>(joinAction, {});

  return (
    <form action={formAction} className="space-y-3">
      <input type="hidden" name="slug" value={slug} />

      {state.error ? <p className="error-text">{tErrors(state.error.replace('errors.', '') as never)}</p> : null}

      <div className="field">
        <Label htmlFor="full_name">{t('fullName')}</Label>
        <Input id="full_name" name="full_name" required autoComplete="name" />
      </div>

      <div className="field">
        <Label htmlFor="phone">{t('phone')}</Label>
        <Input
          id="phone"
          name="phone"
          required
          inputMode="tel"
          dir="ltr"
          autoComplete="tel"
          placeholder={phonePlaceholder(country)}
        />
      </div>

      <label className="flex items-start gap-2 text-sm text-muted-foreground">
        <input type="checkbox" name="opt_in" className="mt-0.5" />
        <span>{t('optIn')}</span>
      </label>

      <Button type="submit" className="w-full" disabled={pending}>
        {pending ? '...' : t('submit')}
      </Button>

      <p className="hint-text">{t('alreadyHave')}</p>
    </form>
  );
}
