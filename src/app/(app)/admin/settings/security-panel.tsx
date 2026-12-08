'use client';

import { useActionState } from 'react';
import { useTranslations } from 'next-intl';
import { ShieldCheck } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ConfirmSubmit } from '@/components/confirm-submit';
import type { PlatformAdminRow } from '@/lib/repo';
import {
  confirmTotpAction,
  disableTotpAction,
  inviteAdminAction,
  manageAdminAction,
  newRecoveryCodesAction,
  startTotpAction,
  type InviteAdminState,
  type TotpConfirmState,
} from './security-actions';

const field = 'h-9 rounded-md border bg-background px-2.5 text-sm';
const button = 'h-9 rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground';
const ghost = 'h-8 rounded-md border px-2.5 text-xs font-medium hover:bg-muted';
const OK = new Set(['totp_scan', 'totp_off', 'admin_saved']);

function Codes({ codes }: { codes: string[] }) {
  const t = useTranslations('admin');
  return (
    <div className="space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-3" data-testid="recovery-codes">
      <p className="text-sm font-semibold text-amber-900">{t('totpCodesTitle')}</p>
      <p className="text-xs text-amber-900">{t('totpCodesHelp')}</p>
      <ul className="grid grid-cols-2 gap-1 font-mono text-sm" dir="ltr">
        {codes.map((code) => <li key={code} className="select-all">{code}</li>)}
      </ul>
    </div>
  );
}

export function SecurityPanel({
  message,
  totpEnabled,
  scanning,
  qr,
  secret,
  full,
  me,
  admins,
}: {
  message: string | null;
  totpEnabled: boolean;
  scanning: boolean;
  qr: string | null;
  secret: string | null;
  full: boolean;
  me: string;
  admins: PlatformAdminRow[];
}) {
  const t = useTranslations('admin');
  const [confirm, confirmAction] = useActionState<TotpConfirmState, FormData>(confirmTotpAction, {});
  const [fresh, freshAction] = useActionState<TotpConfirmState, FormData>(newRecoveryCodesAction, {});
  const [invite, inviteAction] = useActionState<InviteAdminState, FormData>(inviteAdminAction, {});
  const enabled = totpEnabled || Boolean(confirm.codes);

  return (
    <div className="space-y-5">
      {message && t.has(`secMsg.${message}` as never) ? (
        <p data-testid="sec-msg" data-msg={message} className={`rounded-lg border p-3 text-sm ${OK.has(message) ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-red-200 bg-red-50 text-red-800'}`}>
          {t(`secMsg.${message}` as never)}
        </p>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <ShieldCheck className="h-5 w-5 text-primary" />
            {t('totpTitle')}
            <span data-testid="totp-state" data-on={enabled ? '1' : '0'} className={`rounded-full px-2 py-0.5 text-xs ${enabled ? 'bg-emerald-50 text-emerald-700' : 'bg-muted text-muted-foreground'}`}>
              {enabled ? t('totpOn') : t('totpOff')}
            </span>
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 text-sm">
          <p className="hint-text">{t('totpHelp')}</p>

          {confirm.codes ? <Codes codes={confirm.codes} /> : null}
          {fresh.codes ? <Codes codes={fresh.codes} /> : null}

          {!enabled && !scanning ? (
            <form action={startTotpAction}>
              <button type="submit" className={button}>{t('totpStart')}</button>
            </form>
          ) : null}

          {!enabled && scanning ? (
            <div className="grid gap-4 sm:grid-cols-[180px_1fr]" data-testid="totp-setup">
              {qr ? <div className="h-44 w-44 rounded-lg border bg-white p-2" dangerouslySetInnerHTML={{ __html: qr }} /> : null}
              <div className="space-y-3">
                <ol className="list-decimal space-y-1 ps-5 text-xs">
                  <li>{t('totpStep1')}</li>
                  <li>{t('totpStep2')}</li>
                  <li>{t('totpStep3')}</li>
                </ol>
                <p className="text-xs">
                  {t('totpManual')} <span dir="ltr" className="select-all font-mono" data-testid="totp-secret">{secret}</span>
                </p>
                <form action={confirmAction} className="flex flex-wrap gap-2">
                  <input name="code" inputMode="numeric" autoComplete="one-time-code" dir="ltr" placeholder="123456" className={`${field} w-32 text-center tracking-widest`} required />
                  <button type="submit" className={button}>{t('totpConfirm')}</button>
                </form>
                {confirm.error ? <p className="error-text">{t(`secMsg.${confirm.error}` as never)}</p> : null}
              </div>
            </div>
          ) : null}

          {enabled ? (
            <div className="grid gap-4 sm:grid-cols-2">
              <form action={freshAction} className="space-y-2">
                <p className="text-xs font-medium">{t('totpNewCodes')}</p>
                <div className="flex gap-2">
                  <input name="code" inputMode="numeric" dir="ltr" placeholder={t('totpCodeFromApp')} className={`${field} w-40`} required />
                  <button type="submit" className={ghost}>{t('totpNewCodesBtn')}</button>
                </div>
                {fresh.error ? <p className="error-text">{t(`secMsg.${fresh.error}` as never)}</p> : null}
              </form>
              <form action={disableTotpAction} className="space-y-2">
                <p className="text-xs font-medium">{t('totpDisable')}</p>
                <div className="flex gap-2">
                  <input name="code" dir="ltr" placeholder={t('totpCodeOrRecovery')} className={`${field} w-48`} required />
                  <button type="submit" className={`${ghost} text-destructive`}>{t('totpDisableBtn')}</button>
                </div>
              </form>
            </div>
          ) : null}
        </CardContent>
      </Card>

      {full ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">{t('adminsTitle')}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4 text-sm">
            <p className="hint-text">{t('adminsHelp')}</p>
            <ul className="divide-y rounded-lg border" data-testid="admin-list">
              {admins.map((admin) => (
                <li key={admin.staff_id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5" data-admin={admin.email}>
                  <span>
                    <span className="font-medium">{admin.full_name ?? admin.email}</span>
                    {admin.staff_id === me ? <span className="ms-1 text-xs text-muted-foreground">({t('adminYou')})</span> : null}
                    <span className="block text-xs text-muted-foreground" dir="ltr">{admin.email}</span>
                    <span className="mt-0.5 flex flex-wrap gap-1 text-[11px]">
                      <span className="rounded-full bg-primary/10 px-2 py-0.5 text-primary">{admin.admin_role === 'full' ? t('adminRoleFull') : t('adminRoleSupport')}</span>
                      <span className={`rounded-full px-2 py-0.5 ${admin.status === 'active' ? 'bg-emerald-50 text-emerald-700' : 'bg-muted text-muted-foreground'}`}>{t(`adminStatus.${admin.status}` as never)}</span>
                      {admin.totp_enabled ? <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-emerald-700">2FA</span> : null}
                    </span>
                  </span>
                  {admin.staff_id === me ? null : (
                    <span className="flex flex-wrap gap-1.5">
                      {[
                        admin.admin_role === 'full' ? { op: 'role_support', label: t('adminMakeSupport') } : { op: 'role_full', label: t('adminMakeFull') },
                        admin.status === 'disabled' ? { op: 'enable', label: t('adminEnable') } : admin.status === 'active' ? { op: 'disable', label: t('adminDisable') } : null,
                        admin.totp_enabled ? { op: 'reset_totp', label: t('adminResetTotp') } : null,
                      ]
                        .filter(Boolean)
                        .map((item) => (
                          <form key={item!.op} action={manageAdminAction}>
                            <input type="hidden" name="staff_id" value={admin.staff_id} />
                            <input type="hidden" name="op" value={item!.op} />
                            <button type="submit" className={ghost}>{item!.label}</button>
                          </form>
                        ))}
                      <form action={manageAdminAction}>
                        <input type="hidden" name="staff_id" value={admin.staff_id} />
                        <input type="hidden" name="op" value="remove" />
                        <ConfirmSubmit message={t('adminRemoveConfirm', { email: admin.email })} confirmLabel={t('adminRemove')} className={`${ghost} text-destructive`}>
                          {t('adminRemove')}
                        </ConfirmSubmit>
                      </form>
                    </span>
                  )}
                </li>
              ))}
            </ul>

            <form action={inviteAction} className="space-y-2 rounded-lg border p-3" data-testid="admin-invite">
              <p className="font-medium">{t('adminInvite')}</p>
              <div className="flex flex-wrap gap-2">
                <input name="email" type="email" required dir="ltr" placeholder="name@example.com" className={`${field} min-w-52 flex-1`} />
                <input name="full_name" placeholder={t('adminName')} className={`${field} min-w-40 flex-1`} />
                <select name="role" defaultValue="support" className={field}>
                  <option value="support">{t('adminRoleSupport')}</option>
                  <option value="full">{t('adminRoleFull')}</option>
                </select>
                <button type="submit" className={button}>{t('adminInviteBtn')}</button>
              </div>
              <p className="hint-text">{t('adminRolesHelp')}</p>
              {invite.error ? <p className="error-text">{t(`secMsg.${invite.error}` as never)}</p> : null}
              {invite.link ? (
                <p className="rounded-md bg-emerald-50 p-2 text-xs text-emerald-900" data-testid="admin-invite-link">
                  {invite.emailed ? t('adminInviteEmailed') : t('adminInviteCopy')}{' '}
                  <span dir="ltr" className="select-all break-all font-mono">{invite.link}</span>
                </p>
              ) : null}
            </form>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
