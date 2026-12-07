'use client';

import { useActionState, useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { UserPlus } from 'lucide-react';
import { inviteStaffAction, type InviteState } from './actions';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { CopyButton } from '@/components/copy-button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { SubmitButton } from '@/components/submit-button';
import type { Branch } from '@/lib/types';

const selectClass =
  'flex h-9 w-full rounded-md border border-input bg-background px-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring';

export function InviteDialog({ branches, canInviteOwner }: { branches: Branch[]; canInviteOwner: boolean }) {
  const t = useTranslations('staff');
  const tCommon = useTranslations('common');
  const tErrors = useTranslations('errors');
  const tRoles = useTranslations('roles');
  const tAuth = useTranslations('auth');
  const [open, setOpen] = useState(false);
  const [role, setRole] = useState('cashier');
  const [state, formAction] = useActionState<InviteState, FormData>(inviteStaffAction, {});

  useEffect(() => {
    if (state?.ok) setOpen(false);
  }, [state?.ok]);

  const errorText = state?.error
    ? state.error.startsWith('errors.')
      ? tErrors(state.error.replace('errors.', '') as never)
      : state.error.startsWith('auth.')
        ? tAuth(state.error.replace('auth.', '') as never)
        : state.error.startsWith('common.')
          ? tCommon(state.error.replace('common.', '') as never)
          : t('branchHint')
    : null;

  return (
    <div className="space-y-3">
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogTrigger asChild>
          <Button size="sm">
            <UserPlus className="h-4 w-4" />
            {t('invite')}
          </Button>
        </DialogTrigger>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('inviteTitle')}</DialogTitle>
          </DialogHeader>
          <form action={formAction} className="space-y-4">
            <div className="field">
              <Label htmlFor="invite-email">{tCommon('email')}</Label>
              <Input id="invite-email" name="email" type="email" dir="ltr" required />
            </div>
            <div className="field">
              <Label htmlFor="invite-name">{t('fullName')}</Label>
              <Input id="invite-name" name="full_name" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="field">
                <Label htmlFor="invite-role">{t('role')}</Label>
                <select
                  id="invite-role"
                  name="role"
                  className={selectClass}
                  value={role}
                  onChange={(event) => setRole(event.target.value)}
                >
                  <option value="cashier">{tRoles('cashier')}</option>
                  <option value="manager">{tRoles('manager')}</option>
                  {canInviteOwner ? <option value="owner">{tRoles('owner')}</option> : null}
                </select>
              </div>
              <div className="field">
                <Label htmlFor="invite-branch">{t('branch')}</Label>
                <select
                  id="invite-branch"
                  name="branch_id"
                  className={selectClass}
                  disabled={role !== 'cashier'}
                  required={role === 'cashier'}
                >
                  <option value="">—</option>
                  {branches.map((branch) => (
                    <option key={branch.id} value={branch.id}>
                      {branch.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            {role === 'cashier' ? <p className="hint-text">{t('branchHint')}</p> : null}

            {errorText ? <p className="error-text">{errorText}</p> : null}

            <DialogFooter>
              <SubmitButton>{t('invite')}</SubmitButton>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {state?.ok && state.inviteUrl ? (
        <div className="rounded-lg border bg-background p-3 text-sm">
          <p className="font-medium">{state.sent ? t('sent') : t('noEmail')}</p>
          <div className="mt-2 flex items-center gap-2">
            <code dir="ltr" className="flex-1 truncate rounded bg-muted px-2 py-1 text-xs">
              {state.inviteUrl}
            </code>
            <CopyButton value={state.inviteUrl} />
          </div>
        </div>
      ) : null}
    </div>
  );
}
