'use client';

import { useActionState, useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Pencil } from 'lucide-react';
import { updateBranchAction, type BranchState } from './actions';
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

/** Fixing a name, a city, a phone or an address, without deleting the branch and losing its menu and QR. */
export function EditBranchDialog({
  branch,
}: {
  branch: { id: string; name: string; city: string | null; phone: string | null; address: string | null; address_en?: string | null };
}) {
  const t = useTranslations('branches');
  const tCommon = useTranslations('common');
  const [open, setOpen] = useState(false);
  const [state, formAction] = useActionState<BranchState, FormData>(updateBranchAction, {});

  useEffect(() => {
    if (state?.ok) setOpen(false);
  }, [state?.ok]);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" type="button">
          <Pencil className="h-3.5 w-3.5" />
          {tCommon('edit')}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('editTitle')}</DialogTitle>
        </DialogHeader>
        <form action={formAction} className="space-y-4">
          <input type="hidden" name="id" value={branch.id} />
          <div className="field">
            <Label htmlFor={`branch-name-${branch.id}`}>{t('name')}</Label>
            <Input id={`branch-name-${branch.id}`} name="name" defaultValue={branch.name} required />
          </div>
          <div className="field">
            <Label htmlFor={`branch-city-${branch.id}`}>{t('city')}</Label>
            <Input id={`branch-city-${branch.id}`} name="city" defaultValue={branch.city ?? ''} />
          </div>
          <div className="field">
            <Label htmlFor={`branch-address-${branch.id}`}>{t('address')}</Label>
            <Input id={`branch-address-${branch.id}`} name="address" defaultValue={branch.address ?? ''} />
          </div>
          <div className="field">
            <Label htmlFor={`branch-address-en-${branch.id}`}>{t('addressEn')}</Label>
            <Input id={`branch-address-en-${branch.id}`} name="address_en" dir="ltr" defaultValue={branch.address_en ?? ''} placeholder="12 Abbas El Akkad St, Nasr City" />
          </div>
          <div className="field">
            <Label htmlFor={`branch-phone-${branch.id}`}>{t('phone')}</Label>
            <Input id={`branch-phone-${branch.id}`} name="phone" dir="ltr" defaultValue={branch.phone ?? ''} />
          </div>

          {state?.error ? <p className="error-text">{t('name')}</p> : null}

          <DialogFooter>
            <SubmitButton>{tCommon('save')}</SubmitButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
