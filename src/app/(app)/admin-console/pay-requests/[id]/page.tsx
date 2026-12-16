import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getLocale, getTranslations } from 'next-intl/server';
import { requirePlatformAdmin } from '@/lib/auth';
import { formatDateTime, formatMoney } from '@/lib/format';
import { getPaymentRequest, OPEN_STATUSES, savedAccount } from '@/lib/billing/requests';
import { listPlans, planLabel } from '@/lib/billing/entitlements';
import { detailsWhatsApp } from '@/lib/billing/request-mail';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ActionDialog } from '@/components/action-dialog';
import { confirmRequestAction, rejectRequestAction, sendDetailsAction } from '../actions';

export const dynamic = 'force-dynamic';

const OK = new Set(['created', 'details_sent', 'paid_receipt', 'paid_no_receipt', 'rejected']);
const field = 'rounded-md border bg-background px-3 text-sm';

export default async function PayRequestPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ msg?: string }> }) {
  const { staff } = await requirePlatformAdmin();
  const full = staff.admin_role === 'full';
  const t = await getTranslations('admin.payReq');
  const locale = await getLocale();
  const { id } = await params;
  const { msg } = await searchParams;
  const request = await getPaymentRequest(id);
  if (!request) notFound();
  const open = OPEN_STATUSES.includes(request.status);
  const account = await savedAccount(request.method);
  const whatsapp = request.pay_details ? detailsWhatsApp(request) : null;
  const money = formatMoney(request.amount, request.currency, locale);
  const plan = (await listPlans()).find((row) => row.id === request.plan_id);
  const planName = plan ? planLabel(plan, locale) : request.plan_id;

  return (
    <div className="max-w-3xl space-y-5" data-testid="pay-request-page" data-status={request.status}>
      <div>
        <Link href="/admin-console/pay-requests" className="text-xs text-muted-foreground hover:underline">← {t('title')}</Link>
        <h1 className="page-title">
          <span dir="ltr" className="num">{request.reference}</span> · {request.merchant_name}
        </h1>
        <p className="page-subtitle">
          {t(`status.${request.status}`)} · <Link href={`/admin-console/merchants/${request.merchant_id}?tab=subscription`} className="hover:underline">{t('openShop')}</Link>
        </p>
      </div>

      {msg ? (
        <p className={`rounded-lg border p-3 text-sm ${OK.has(msg) ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-red-200 bg-red-50 text-red-800'}`} data-testid="pay-request-msg">
          {t.has(`msg.${msg}` as never) ? t(`msg.${msg}` as never) : t('msg.failed')}
        </p>
      ) : null}

      <Card>
        <CardContent className="grid gap-2 pt-5 text-sm sm:grid-cols-2">
          <p>{t('plan')}: <span className="font-semibold">{planName}</span> · {t('monthsN', { n: request.months })}</p>
          <p>{t('amount')}: <span dir="ltr" className="num font-semibold">{money}</span></p>
          <p>{t('how')}: <span className="font-semibold">{t(`method.${request.method}`)}</span></p>
          <p>{t('askedBy')}: <span dir="ltr">{request.requested_by ?? '—'}</span> · <span className="num" dir="ltr">{formatDateTime(request.created_at, locale)}</span></p>
          {request.payer_ref ? (
            <p className="sm:col-span-2 rounded-md bg-sky-50 p-2 text-sky-900" data-testid="payer-ref">
              {t('payerRef')}: <span dir="ltr" className="num select-all font-semibold">{request.payer_ref}</span>
              {request.payer_note ? <span className="block text-xs">{request.payer_note}</span> : null}
            </p>
          ) : null}
          {request.reject_reason ? <p className="sm:col-span-2 text-red-700">{t('rejectedFor', { reason: request.reject_reason })}</p> : null}
        </CardContent>
      </Card>

      {open ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">{request.pay_details ? t('detailsSentTitle') : t('sendTitle')}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <form action={sendDetailsAction} className="space-y-2" data-testid="send-details">
              <input type="hidden" name="request_id" value={request.id} />
              <textarea
                name="details"
                rows={4}
                required
                defaultValue={request.pay_details ?? account}
                placeholder={t('detailsPlaceholder', { method: t(`method.${request.method}`) })}
                className={`${field} w-full py-2`}
                dir="auto"
              />
              <p className="hint-text">{account ? t('detailsHint') : t('detailsNoSaved')}</p>
              <button type="submit" className="h-9 rounded-md bg-primary px-3 text-sm font-semibold text-primary-foreground">
                {request.pay_details ? t('resend') : t('send')}
              </button>
            </form>
            {whatsapp ? (
              <a href={whatsapp} target="_blank" rel="noopener noreferrer" className="inline-flex h-9 items-center rounded-md px-3 text-sm font-semibold text-white" style={{ backgroundColor: '#25D366' }} data-testid="details-whatsapp">
                {t('sendWhatsapp')}
              </a>
            ) : request.pay_details ? (
              <p className="text-xs text-amber-700">{t('noWhatsapp')}</p>
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      {open && full ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">{t('decideTitle')}</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-wrap items-end gap-3 text-sm">
            <form action={confirmRequestAction} className="flex flex-wrap items-end gap-2" data-testid="confirm-request">
              <input type="hidden" name="request_id" value={request.id} />
              <label className="flex flex-col gap-1">
                <span className="text-xs font-medium">{t('amountReceived')}</span>
                <input name="amount" inputMode="decimal" dir="ltr" placeholder={String(request.amount)} className={`${field} h-9 w-32`} />
              </label>
              <button type="submit" className="h-9 rounded-md bg-emerald-600 px-3 text-sm font-semibold text-white">{t('confirm')}</button>
            </form>
            <ActionDialog label={t('reject')} title={t('rejectTitle', { ref: request.reference })} testId="dlg-reject">
              <form action={rejectRequestAction} className="space-y-2">
                <input type="hidden" name="request_id" value={request.id} />
                <input name="reason" required maxLength={500} placeholder={t('rejectReason')} className={`${field} h-9 w-full`} />
                <button type="submit" className="h-9 rounded-md bg-red-600 px-3 text-sm font-semibold text-white">{t('reject')}</button>
              </form>
            </ActionDialog>
            <p className="hint-text w-full">{t('confirmHint')}</p>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
