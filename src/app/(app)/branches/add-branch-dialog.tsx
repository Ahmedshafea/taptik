'use client';

import { useActionState, useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Plus } from 'lucide-react';
import { createBranchAction, type BranchState } from './actions';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { SubmitButton } from '@/components/submit-button';

export function AddBranchDialog() {
  const t = useTranslations('branches');
  const tCommon = useTranslations('common');
  const tErrors = useTranslations('errors');
  const [open, setOpen] = useState(false);
  const [state, formAction] = useActionState<BranchState, FormData>(createBranchAction, {});

  useEffect(() => {
    if (state?.ok) setOpen(false);
  }, [state?.ok]);

  const errorText = state?.error
    ? state.error.startsWith('errors.')
      ? tErrors(state.error.replace('errors.', '') as never)
      : t('name')
    : null;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm">
          <Plus className="h-4 w-4" />
          {t('add')}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('add')}</DialogTitle>
        </DialogHeader>
        <form action={formAction} className="space-y-4">
          <div className="field">
            <Label htmlFor="branch-name">{t('name')}</Label>
            <Input id="branch-name" name="name" required />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="field">
              <Label htmlFor="branch-code">
                {t('code')} <span className="hint-text">({tCommon('optional')})</span>
              </Label>
              <Input id="branch-code" name="code" dir="ltr" />
            </div>
            <div className="field">
              <Label htmlFor="branch-city">{t('city')}</Label>
              <Input id="branch-city" name="city" />
            </div>
          </div>
          <div className="field">
            <Label htmlFor="branch-address">{t('address')}</Label>
            <Input id="branch-address" name="address" />
          </div>
          <div className="field">
            <Label htmlFor="branch-phone">{t('phone')}</Label>
            <Input id="branch-phone" name="phone" dir="ltr" />
          </div>

          {errorText ? <p className="error-text">{errorText}</p> : null}

          <DialogFooter>
            <SubmitButton>{tCommon('save')}</SubmitButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
