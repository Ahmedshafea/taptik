import { adminGrantDays } from '@/lib/billing/trial';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getLocale, getTranslations } from 'next-intl/server';
import { requirePlatformAdmin } from '@/lib/auth';
import { formatDate, formatDateTime, formatMoney, formatNumber } from '@/lib/format';
import { getMerchantAdmin, listBranches, listPlansAdmin } from '@/lib/repo';
import { listAudit } from '@/lib/admin-audit';
import { getEntitlement, parseFeatures, parseLimitOverrides, planLabel } from '@/lib/billing/entitlements';
import { listPayments, PAYMENT_METHODS } from '@/lib/billing/service';
import { getBillingConfig } from '@/lib/platform-config';
import { shopState } from '@/lib/shop-state';
import { PLAN_CURRENCIES } from '@/lib/plan-currencies';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ConfirmSubmit } from '@/components/confirm-submit';
import { LinkMaker } from '@/components/link-maker';
import { ActionDialog } from '@/components/action-dialog';
import { ownerResetLinkAction } from '../../actions';
import { supportResetEmailAction } from '../support-actions';
import { SupportTab } from './support-tab';
import { openRequest, REQUEST_METHODS, REQUEST_MONTHS } from '@/lib/billing/requests';
import { adminCreateRequestAction } from '../../pay-requests/actions';
import { socialLink } from '@/lib/socials';
import { NotesTab } from './notes-tab';
import {
  adminActivateAction,
  adminArchiveAction,
  adminBranchAction,
  adminChangePlanAction,
  adminDeleteAction,
  adminExceptionsAction,
  adminExtendAction,
  adminImpersonateAction,
  adminResendReceiptAction,
  adminShopDataAction,
  adminStopAction,
  adminTrialAction,
} from '../actions';

export const dynamic = 'force-dynamic';

const FEATURE_KEYS = ['orders', 'daily_digest', 'loyalty', 'csv_export', 'wallet_messages'] as const;
const LIMIT_KEYS = ['branches', 'items', 'tables', 'staff', 'customers'] as const;
const OK_MSGS = new Set([
  'activated', 'activated_receipt', 'extended', 'plan_changed', 'trial', 'stopped', 'exceptions_saved', 'data_saved',
  'branches_saved', 'receipt_sent', 'archived', 'unarchived',
  'reset_sent', 'unlocked', 'invite_sent', 'order_reopened', 'note_saved', 'escalated', 'resolved',
]);

const field = 'h-9 rounded-md border bg-background px-2.5 text-sm';
const button = 'h-9 rounded-md bg-primary px-3 text-sm font-semibold text-primary-foreground';
const ghost = 'h-9 rounded-md border px-3 text-sm font-medium hover:bg-muted';

export default async function AdminShopPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ msg?: string; tab?: string }> }) {
  const { staff } = await requirePlatformAdmin();
  const full = staff.admin_role === 'full';
  const { id } = await params;
  const sp = await searchParams;
  const view = await getMerchantAdmin(id);
  if (!view) notFound();
  const t = await getTranslations('admin');
  const tFeature = await getTranslations('billing.features');
  const locale = await getLocale();
  const { merchant, sub, owner, counts } = view;

  const [plans, rules, ent, payments, branches, audit] = await Promise.all([
    listPlansAdmin([...PLAN_CURRENCIES]),
    getBillingConfig(),
    getEntitlement(id),
    listPayments(id, 50),
    listBranches(id),
    listAudit({ merchantId: id, limit: 100 }),
  ]);
  const payRequest = await openRequest(id);
  const state = shopState(
    { archived_at: merchant.archived_at, sub_status: sub?.status ?? null, sub_trial_ends_at: sub?.trial_ends_at ?? null, sub_period_end: sub?.current_period_end ?? null },
    rules.graceDays
  );
  const planOf = (planId: string | null | undefined) => plans.find((plan) => plan.id === planId);
  const planName = (planId: string | null | undefined) => {
    const plan = planOf(planId);
    return plan ? planLabel(plan, locale) : planId ?? '—';
  };
  const currentPlan = planOf(sub?.plan_id);
  const listPrice = currentPlan?.prices[merchant.currency] ?? null;
  const end = sub?.status === 'trialing' ? sub.trial_ends_at : sub?.current_period_end;
  const extendDefault = new Date(Math.max(Date.now(), end ? new Date(end).getTime() : 0) + 30 * 86_400_000).toISOString().slice(0, 10);
  const extras = parseFeatures(merchant.extra_features);
  const overrides = parseLimitOverrides(merchant.limit_overrides);
  const msg = sp.msg ?? '';
  const TABS = full
    ? (['overview', 'support', 'notes', 'exceptions', 'data', 'audit'] as const)
    : (['overview', 'support', 'notes', 'data', 'audit'] as const);
  const tab = (TABS as readonly string[]).includes(sp.tab ?? '') ? (sp.tab as (typeof TABS)[number]) : 'overview';
  const msgText = msg ? (t.has(`shopMsg.${msg}` as never) ? t(`shopMsg.${msg}` as never) : t.has(`shopMsg.err_${msg}` as never) ? t(`shopMsg.err_${msg}` as never) : t('shopMsg.failed')) : null;
  const planOptions = plans.map((plan) => (
    <option key={plan.id} value={plan.id}>
      {planLabel(plan, locale)}
      {plan.prices[merchant.currency] ? ` (${plan.prices[merchant.currency]})` : ''}
      {plan.is_active ? '' : ` · ${t('planHidden')}`}
    </option>
  ));

  return (
    <div className="space-y-5" data-testid="shop-admin">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link href="/admin-console/merchants" className="text-xs text-muted-foreground hover:underline">← {t('merchants')}</Link>
          <h1 className="page-title">{merchant.name}</h1>
          <p className="page-subtitle">
            <span data-testid="shop-state" data-state={state}>{t(`shopState.${state}`)}</span> · {planName(sub?.plan_id)}
            {end && ['trial', 'active', 'grace', 'ended'].includes(state) ? (
              <>
                {' '}· {t('endsOn')} <span dir="ltr" className="num">{formatDate(end, locale)}</span>
              </>
            ) : null}
          </p>
        </div>
        <div className="flex flex-wrap gap-2" data-testid="shop-actions">
          {full ? (
            <ActionDialog label={t('activate')} title={t('recordPayment')} testId="dlg-activate" tone="primary">
          <form action={adminActivateAction} className="space-y-2" data-testid="activate-form">
            <input type="hidden" name="merchant_id" value={id} />
            <div className="flex flex-wrap items-end gap-2">
              <select name="plan_id" defaultValue={sub?.plan_id ?? plans[0]?.id} className={field} aria-label={t('plan')}>{planOptions}</select>
              <select name="months" defaultValue="1" className={field} aria-label={t('months')}>
                {[1, 2, 3, 6, 12].map((n) => <option key={n} value={n}>{t('monthsN', { n })}</option>)}
              </select>
              <input name="amount" inputMode="decimal" dir="ltr" placeholder={t('amountPaid')} className={`${field} w-28`} />
              <select name="method" defaultValue="instapay" className={field} aria-label={t('payMethod')}>
                {PAYMENT_METHODS.map((method) => <option key={method} value={method}>{t(`method.${method}`)}</option>)}
              </select>
              <input name="note" placeholder={t('payNote')} className={`${field} min-w-48 flex-1`} />
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <label className="flex items-center gap-1.5 text-xs">
                <input type="checkbox" name="send_receipt" defaultChecked className="h-4 w-4" />
                {t('sendReceipt')}
              </label>
              <button type="submit" className={button}>{t('activate')}</button>
            </div>
            <p className="hint-text">{t('activateHelp')}</p>
          </form>
            </ActionDialog>
          ) : null}
          {full ? (
          <ActionDialog label={t('startTrial')} title={t('startTrial')} testId="dlg-trial">
            <form action={adminTrialAction} className="space-y-2" data-testid="trial-form">
              <input type="hidden" name="merchant_id" value={id} />
              <div className="flex flex-wrap gap-2">
                <select name="plan_id" defaultValue={sub?.plan_id} className={field}>{planOptions}</select>
                <input name="days" type="number" min={1} max={90} dir="ltr" defaultValue={adminGrantDays(rules.trialDays, currentPlan?.trial_days)} className={`${field} w-20`} aria-label={t('trialDays')} />
                <input name="reason" placeholder={t('reasonOptional')} className={`${field} flex-1`} />
                <button type="submit" className={ghost}>{t('startTrial')}</button>
              </div>
            </form>
          </ActionDialog>
          ) : null}
          {full ? (
            <>
              <ActionDialog label={t('extend')} title={t('extendTitle')} testId="dlg-extend">
            <form action={adminExtendAction} className="space-y-2" data-testid="extend-form">
              <input type="hidden" name="merchant_id" value={id} />
              <div className="flex flex-wrap gap-2">
                <input type="date" name="until" dir="ltr" defaultValue={extendDefault} className={field} />
                <input name="reason" required placeholder={t('reasonRequired')} className={`${field} flex-1`} />
                <button type="submit" className={ghost}>{t('extend')}</button>
              </div>
              <p className="hint-text">{t('extendHelp')}</p>
            </form>
              </ActionDialog>
              <ActionDialog label={t('changePlanBtn')} title={t('changePlanTitle')} testId="dlg-plan">
            <form action={adminChangePlanAction} className="space-y-2" data-testid="change-plan-form">
              <input type="hidden" name="merchant_id" value={id} />
              <div className="flex flex-wrap gap-2">
                <select name="plan_id" defaultValue={sub?.plan_id} className={field}>{planOptions}</select>
                <input name="reason" required placeholder={t('reasonRequired')} className={`${field} flex-1`} />
                <button type="submit" className={ghost}>{t('changePlanBtn')}</button>
              </div>
              <p className="hint-text">{t('changePlanHelp')}</p>
            </form>
              </ActionDialog>
              {sub && sub.status !== 'canceled' && sub.status !== 'pending' ? (
                <ActionDialog label={t('stop')} title={t('stop')} testId="dlg-stop" tone="danger">
              <form action={adminStopAction} className="space-y-2" data-testid="stop-form">
                <input type="hidden" name="merchant_id" value={id} />
                <div className="flex flex-wrap gap-2">
                  <input name="reason" required placeholder={t('reasonRequired')} className={`${field} flex-1`} />
                  <ConfirmSubmit message={t('stopConfirm', { name: merchant.name })} confirmLabel={t('stop')} className="h-9 rounded-md border border-destructive px-3 text-sm font-medium text-destructive hover:bg-destructive/10">
                    {t('stop')}
                  </ConfirmSubmit>
                </div>
              </form>
                </ActionDialog>
              ) : null}
            </>
          ) : null}
          {/* entering as the owner gives every owner power, so only full admins may (support admins cannot) */}
          {full && owner?.user_id ? (
            <form action={adminImpersonateAction}>
              <input type="hidden" name="merchant_id" value={id} />
              <ConfirmSubmit message={t('impersonateConfirm', { name: merchant.name })} confirmLabel={t('impersonate')} className={ghost}>
                {t('impersonate')}
              </ConfirmSubmit>
            </form>
          ) : null}
        </div>
      </div>

      {msgText ? (
        <p data-testid="shop-msg" data-msg={msg} className={`rounded-lg border p-3 text-sm ${OK_MSGS.has(msg) ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-red-200 bg-red-50 text-red-800'}`}>
          {msgText}
        </p>
      ) : null}

      <nav className="flex gap-1 overflow-x-auto border-b" data-testid="shop-tabs">
        {TABS.map((key) => (
          <Link
            key={key}
            href={`/admin-console/merchants/${id}?tab=${key}`}
            data-tab={key}
            className={`-mb-px whitespace-nowrap border-b-2 px-3 py-2 text-sm ${tab === key ? 'border-primary font-semibold text-primary' : 'border-transparent text-muted-foreground hover:text-foreground'}`}
          >
            {t(`shopTab.${key}`)}
          </Link>
        ))}
      </nav>

      {tab === 'overview' ? (
        <>
        <Card>
          <CardContent className="grid gap-3 pt-5 text-sm sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <p className="text-xs text-muted-foreground">{t('ownerCol')}</p>
              <p className="font-medium">{owner?.full_name ?? '—'}</p>
              <p dir="ltr" className="text-xs">{owner?.email ?? '—'}</p>
              {(() => {
                const phone = merchant.phone || owner?.phone || '';
                const chat = socialLink('whatsapp', phone, merchant.country);
                return chat ? (
                  <a href={chat} target="_blank" rel="noopener noreferrer" dir="ltr" className="num text-xs font-semibold text-emerald-700 hover:underline" data-testid="owner-whatsapp">
                    WhatsApp {phone}
                  </a>
                ) : (
                  <p className="text-xs text-amber-700">{t('sup.noWhatsapp')}</p>
                );
              })()}
            </div>
            <div>
              <p className="text-xs text-muted-foreground">{t('priceCol')}</p>
              <p className="num font-medium">
                {sub?.custom_price !== null && sub?.custom_price !== undefined
                  ? `${formatMoney(sub.custom_price, merchant.currency)} · ${t('customPriceTag')}`
                  : listPrice !== null
                    ? formatMoney(listPrice, merchant.currency)
                    : '—'}
              </p>
              <p className="text-xs text-muted-foreground">{t('createdAt')}: {formatDate(merchant.created_at, locale)}</p>
            </div>
            <div className="text-xs">
              <p className="text-muted-foreground">{t('usage')}</p>
              {LIMIT_KEYS.map((key) => (
                <p key={key} data-usage={key}>
                  {t(`limitName.${key}`)}: <span className="num font-medium">{formatNumber(counts[key])}</span>
                  {ent.limits[key] !== null ? <span className="num text-muted-foreground"> / {formatNumber(ent.limits[key] as number)}</span> : null}
                </p>
              ))}
              <p>{t('ordersCount')}: <span className="num font-medium">{formatNumber(counts.orders)}</span></p>
            </div>
            <div className="space-y-2 text-xs">
              <p className="text-muted-foreground">{t('ownerAccess')}</p>
              {owner?.user_id ? (
                <form action={supportResetEmailAction} data-testid="reset-email-form">
                  <input type="hidden" name="merchant_id" value={id} />
                  <ConfirmSubmit message={t('sup.resetEmailConfirm', { email: owner.email })} confirmLabel={t('sup.resetEmail')} className="rounded-md border px-2 py-1 text-xs font-medium hover:bg-muted">
                    {t('sup.resetEmail')}
                  </ConfirmSubmit>
                </form>
              ) : null}
              {/* a link on screen can take over the shop: full admins only, and it is recorded */}
              {full ? (
                <LinkMaker
                  action={ownerResetLinkAction}
                  id={id}
                  label={t('ownerResetLink')}
                  note={t('ownerResetNote')}
                  copyLabel={t('copyLink')}
                  copiedLabel={t('copied')}
                />
              ) : null}
              {merchant.slug ? (
                <a href={`/m/${branches.find((branch) => branch.is_active)?.menu_slug ?? ''}`} target="_blank" rel="noreferrer" className="block text-primary hover:underline">
                  {t('openMenu')}
                </a>
              ) : null}
            </div>
          </CardContent>
        </Card>

        {/* asking the shop to pay by hand: one request at a time */}
        <Card id="pay-request" data-testid="shop-pay-request">
          <CardHeader>
            <CardTitle className="text-base">{t('payReq.shopTitle')}</CardTitle>
          </CardHeader>
          <CardContent className="text-sm">
            {payRequest ? (
              <Link href={`/admin-console/pay-requests/${payRequest.id}`} className="font-semibold text-primary hover:underline">
                <span dir="ltr" className="num">{payRequest.reference}</span> · {t(`payReq.status.${payRequest.status}`)} →
              </Link>
            ) : (
              <form action={adminCreateRequestAction} className="flex flex-wrap items-end gap-2">
                <input type="hidden" name="merchant_id" value={id} />
                <select name="plan_id" defaultValue={sub?.plan_id ?? 'menu'} className="h-9 rounded-md border bg-background px-2 text-sm">
                  {plans.filter((plan) => plan.is_active).map((plan) => <option key={plan.id} value={plan.id}>{plan.name}</option>)}
                </select>
                <select name="months" defaultValue="1" className="h-9 rounded-md border bg-background px-2 text-sm">
                  {REQUEST_MONTHS.map((n) => <option key={n} value={n}>{t('payReq.monthsN', { n })}</option>)}
                </select>
                <select name="method" defaultValue="instapay" className="h-9 rounded-md border bg-background px-2 text-sm">
                  {REQUEST_METHODS.map((m) => <option key={m} value={m}>{t(`payReq.method.${m}`)}</option>)}
                </select>
                <button type="submit" className="h-9 rounded-md border px-3 text-sm font-medium hover:bg-muted">{t('payReq.askToPay')}</button>
              </form>
            )}
          </CardContent>
        </Card>

        {/* payments */}
        <Card id="payments">
          <CardHeader>
            <CardTitle className="text-base">{t('paymentsTitle')}</CardTitle>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            {payments.length === 0 ? <p className="text-sm text-muted-foreground">{t('noPayments')}</p> : (
              <table className="w-full text-sm" data-testid="payments-table">
                <thead>
                  <tr className="border-b text-xs text-muted-foreground">
                    <th className="py-1.5 text-start">{t('invoiceNo')}</th>
                    <th className="py-1.5 text-start">{t('createdAt')}</th>
                    <th className="py-1.5 text-start">{t('plan')}</th>
                    <th className="py-1.5 text-start">{t('amountPaid')}</th>
                    <th className="py-1.5 text-start">{t('payMethod')}</th>
                    <th className="py-1.5 text-start">{t('payNote')}</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {payments.map((payment) => (
                    <tr key={payment.id} className="border-b last:border-0" data-invoice={payment.invoice_no ?? ''}>
                      <td className="num py-1.5">{payment.invoice_no ? `#${payment.invoice_no}` : '—'}</td>
                      <td className="num py-1.5 text-xs">{formatDateTime(payment.paid_at ?? payment.created_at, locale)}</td>
                      <td className="py-1.5 text-xs">{planName(payment.plan_id)}{payment.months ? ` · ${t('monthsN', { n: payment.months })}` : ''}</td>
                      <td className="num py-1.5">{formatMoney(payment.amount_cents / 100, payment.currency)}</td>
                      <td className="py-1.5 text-xs">{payment.method ? t(`method.${payment.method}` as never) : payment.provider}</td>
                      <td className="py-1.5 text-xs text-muted-foreground">{payment.note ?? ''}</td>
                      <td className="py-1.5 text-end">
                        {payment.status === 'paid' ? (
                          <form action={adminResendReceiptAction}>
                            <input type="hidden" name="merchant_id" value={id} />
                            <input type="hidden" name="payment_id" value={payment.id} />
                            <button type="submit" className="text-xs text-primary hover:underline">{t('resendReceipt')}</button>
                          </form>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </CardContent>
        </Card>
        </>
      ) : null}

      {tab === 'support' ? <SupportTab id={id} timezone={merchant.timezone} currency={merchant.currency} /> : null}
      {tab === 'notes' ? <NotesTab id={id} full={full} /> : null}

      {/* exceptions */}
      {tab === 'exceptions' ? (
      <Card id="exceptions">
        <CardHeader>
          <CardTitle className="text-base">{t('exceptionsTitle')}</CardTitle>
        </CardHeader>
        <CardContent>
          <form action={adminExceptionsAction} className="space-y-4 text-sm" data-testid="exceptions-form">
            <input type="hidden" name="merchant_id" value={id} />
            <p className="hint-text">{t('exceptionsHelp')}</p>
            <label className="field flex max-w-xs flex-col">
              <span className="text-xs font-medium">{t('customPrice', { currency: merchant.currency })}</span>
              <input name="custom_price" inputMode="decimal" dir="ltr" defaultValue={sub?.custom_price ?? ''} placeholder={listPrice !== null ? String(listPrice) : t('asPlan')} className={field} />
            </label>
            <fieldset className="space-y-1.5">
              <legend className="text-xs font-medium">{t('extraFeatures')}</legend>
              <div className="flex flex-wrap gap-2">
                {FEATURE_KEYS.map((feature) => {
                  const inPlan = currentPlan?.features.includes(feature) ?? false;
                  return (
                    <label key={feature} className={`flex items-center gap-1.5 rounded-md border px-2 py-1 text-xs ${inPlan ? 'opacity-60' : ''}`}>
                      <input type="checkbox" name="extra_features" value={feature} defaultChecked={extras.includes(feature)} disabled={inPlan} className="h-4 w-4" />
                      {tFeature(feature)}
                      {inPlan ? <span className="text-muted-foreground">({t('inPlan')})</span> : null}
                    </label>
                  );
                })}
              </div>
            </fieldset>
            <fieldset className="space-y-1.5">
              <legend className="text-xs font-medium">{t('limitOverrides')}</legend>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                {LIMIT_KEYS.map((key) => {
                  const planValue = currentPlan ? currentPlan[{ branches: 'branch_limit', items: 'item_limit', tables: 'table_limit', staff: 'staff_limit', customers: 'customer_limit' }[key] as 'branch_limit'] : null;
                  return (
                    <label key={key} className="field flex flex-col">
                      <span className="text-xs text-muted-foreground">{t(`limitName.${key}`)}</span>
                      <input
                        name={`limit_${key}`}
                        inputMode="numeric"
                        dir="ltr"
                        defaultValue={overrides[key] ?? ''}
                        placeholder={planValue === null || planValue === undefined ? t('asPlanUnlimited') : t('asPlanN', { n: planValue })}
                        className={field}
                      />
                    </label>
                  );
                })}
              </div>
            </fieldset>
            <div className="flex flex-wrap gap-2">
              <input name="reason" placeholder={t('reasonOptional')} className={`${field} flex-1`} />
              <button type="submit" className={button}>{t('save')}</button>
            </div>
          </form>
        </CardContent>
      </Card>

      ) : null}

      {/* shop data + branches */}
      {tab === 'data' ? (
      <>
      <div className="grid gap-5 lg:grid-cols-2">
        <Card id="data">
          <CardHeader>
            <CardTitle className="text-base">{t('shopData')}</CardTitle>
          </CardHeader>
          <CardContent>
            <form action={adminShopDataAction} className="space-y-3 text-sm" data-testid="data-form">
              <input type="hidden" name="merchant_id" value={id} />
              <label className="field flex flex-col">
                <span className="text-xs font-medium">{t('merchantName')}</span>
                <input name="name" defaultValue={merchant.name} required className={field} />
              </label>
              <label className="field flex flex-col">
                <span className="text-xs font-medium">{t('shopPhone')}</span>
                <input name="phone" dir="ltr" inputMode="tel" defaultValue={merchant.phone ?? ''} className={field} />
              </label>
              <div className="field flex flex-col">
                <span className="text-xs font-medium">{t('shopLogo')}</span>
                <div className="flex items-center gap-3">
                  {merchant.logo_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={merchant.logo_url} alt="" className="h-12 w-12 rounded-md border object-cover" />
                  ) : null}
                  <input type="file" name="logo" accept="image/png,image/jpeg,image/webp" className="text-xs" />
                </div>
                {merchant.logo_url ? (
                  <label className="flex items-center gap-1.5 text-xs">
                    <input type="checkbox" name="remove_logo" className="h-4 w-4" />
                    {t('removeLogo')}
                  </label>
                ) : null}
              </div>
              <button type="submit" className={button}>{t('save')}</button>
            </form>
          </CardContent>
        </Card>

        <Card id="branches">
          <CardHeader>
            <CardTitle className="text-base">{t('branchesCol')}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <ul className="divide-y rounded-md border" data-testid="branch-list">
              {branches.map((branch) => (
                <li key={branch.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2" data-branch={branch.id}>
                  <span className={branch.is_active ? '' : 'text-muted-foreground line-through'}>
                    {branch.name}
                    <span dir="ltr" className="ms-2 text-xs text-muted-foreground">/m/{branch.menu_slug}</span>
                  </span>
                  {full ? (
                  <span className="flex gap-1.5">
                    <form action={adminBranchAction}>
                      <input type="hidden" name="merchant_id" value={id} />
                      <input type="hidden" name="branch_id" value={branch.id} />
                      <input type="hidden" name="op" value={branch.is_active ? 'off' : 'on'} />
                      <button type="submit" className="rounded-md border px-2 py-1 text-xs hover:bg-muted">{branch.is_active ? t('branchOff') : t('branchOn')}</button>
                    </form>
                    <form action={adminBranchAction}>
                      <input type="hidden" name="merchant_id" value={id} />
                      <input type="hidden" name="branch_id" value={branch.id} />
                      <input type="hidden" name="op" value="delete" />
                      <ConfirmSubmit message={t('branchDeleteConfirm', { name: branch.name })} confirmLabel={t('delete')} className="rounded-md border px-2 py-1 text-xs text-destructive hover:bg-destructive/10">
                        {t('delete')}
                      </ConfirmSubmit>
                    </form>
                  </span>
                  ) : null}
                </li>
              ))}
            </ul>
            <form action={adminBranchAction} className="flex gap-2">
              <input type="hidden" name="merchant_id" value={id} />
              <input type="hidden" name="op" value="add" />
              <input name="branch_name" placeholder={t('branchName')} className={`${field} flex-1`} />
              <button type="submit" className={ghost}>{t('branchAdd')}</button>
            </form>
            <p className="hint-text">{t('branchAdminHelp')}</p>
          </CardContent>
        </Card>
      </div>

      {full ? (
      <Card id="danger" className="border-destructive/40">
        <CardHeader>
          <CardTitle className="text-base text-destructive">{t('dangerTitle')}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-5 text-sm">
          <form action={adminArchiveAction} className="space-y-2" data-testid="archive-form">
            <input type="hidden" name="merchant_id" value={id} />
            <input type="hidden" name="archive" value={merchant.archived_at ? '0' : '1'} />
            <p className="hint-text">{merchant.archived_at ? t('unarchiveHelp') : t('archiveHelp')}</p>
            <div className="flex flex-wrap gap-2">
              {merchant.archived_at ? null : <input name="reason" required placeholder={t('reasonRequired')} className={`${field} flex-1`} />}
              <button type="submit" className={ghost}>{merchant.archived_at ? t('unarchive') : t('archive')}</button>
            </div>
          </form>
          <form action={adminDeleteAction} className="space-y-2" data-testid="delete-form">
            <input type="hidden" name="merchant_id" value={id} />
            <p className="hint-text">{t('deleteHelp', { name: merchant.name })}</p>
            <div className="flex flex-wrap gap-2">
              <input name="confirm_name" required placeholder={merchant.name} className={`${field} flex-1`} />
              <input name="reason" required placeholder={t('reasonRequired')} className={`${field} flex-1`} />
              <ConfirmSubmit message={t('deleteConfirm', { name: merchant.name })} confirmLabel={t('deleteForever')} className="h-9 rounded-md bg-destructive px-3 text-sm font-semibold text-destructive-foreground">
                {t('deleteForever')}
              </ConfirmSubmit>
            </div>
          </form>
        </CardContent>
      </Card>
      ) : null}
      </>
      ) : null}

      {/* audit */}
      {tab === 'audit' ? (
      <Card id="audit">
        <CardHeader>
          <CardTitle className="text-base">{t('auditTitle')}</CardTitle>
        </CardHeader>
        <CardContent>
          {audit.length === 0 ? <p className="text-sm text-muted-foreground">{t('auditEmpty')}</p> : (
            <ul className="space-y-2 text-sm" data-testid="audit-list">
              {audit.map((entry) => (
                <li key={entry.id} className="rounded-md border px-3 py-2" data-action={entry.action}>
                  <p className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="font-medium">{t.has(`auditAction.${entry.action}` as never) ? t(`auditAction.${entry.action}` as never) : entry.action}</span>
                    <span className="num text-xs text-muted-foreground" dir="ltr">{formatDateTime(entry.created_at, locale)} · {entry.admin_email ?? '—'}</span>
                  </p>
                  {entry.reason ? <p className="text-xs">{t('reason')}: {entry.reason}</p> : null}
                  {entry.detail ? <p dir="ltr" className="text-start text-[11px] text-muted-foreground">{entry.detail}</p> : null}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      ) : null}
    </div>
  );
}
