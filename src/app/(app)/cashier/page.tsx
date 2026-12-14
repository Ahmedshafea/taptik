import { heldOnCard, recentRewardOrders } from '@/lib/order-reward';
import type { Metadata, Viewport } from 'next';
import Link from 'next/link';
import { getLocale, getTranslations } from 'next-intl/server';
import { requireApp } from '@/lib/auth';
import { getEntitlement } from '@/lib/billing/entitlements';
import { phonePlaceholder, phoneRule } from '@/lib/phone';
import { publicAppUrl } from '@/lib/app-url';
import { MessageCircle } from 'lucide-react';
import { formatDateTime, formatMoney, formatNumber } from '@/lib/format';
import {
  findCustomerByCardCode,
  findCustomerByPhone,
  listBranches,
  listCardTransactions,
  listCustomerCards,
  listPrograms,
} from '@/lib/repo';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { SubmitButton } from '@/components/submit-button';
import {
  addOperationAction,
  adjustPointsAction,
  createCustomerAndCard,
  issueCardAction,
  redeemAction,
} from './actions';
import { CardScanner } from './scanner';
import { InstallPrompt } from './install-prompt';
import { PlanLocked } from '@/components/plan-locked';
import { redirect } from 'next/navigation';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'تسجيل النقاط',
  manifest: '/cashier/manifest.webmanifest',
  icons: { apple: '/api/icon?size=192&bg=0f172a' },
  appleWebApp: { capable: true, title: 'TapTik', statusBarStyle: 'default' },
};

export const viewport: Viewport = {
  themeColor: '#0f172a',
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
};

interface Params {
  q?: string;
  phone?: string;
  msg?: string;
  branch?: string;
  m?: string;
  op?: string;
  p?: string;
  s?: string;
  w?: string;
  approve?: string;
  amount?: string;
  invoice?: string;
  max?: string;
  redeem?: string;
  reward?: string;
}

export default async function CashierPage({ searchParams }: { searchParams: Promise<Params> }) {
  const params = await searchParams;
  const query = (params.q ?? params.phone ?? '').trim();
  const msg = params.msg;

  const { staff, merchant } = await requireApp();
  const t = await getTranslations('cashier');
  const tCommon = await getTranslations('common');
  const tErrors = await getTranslations('errors');
  const tCustomers = await getTranslations('customers');
  const locale = await getLocale();

  const entitlement = await getEntitlement(merchant.id);
  if (entitlement.state === 'blocked') {
    return (
      <div data-testid="cashier-blocked" className="mx-auto w-full max-w-2xl space-y-3 rounded-lg border border-red-200 bg-red-50 p-5 text-sm leading-relaxed text-red-900">
        <h1 className="text-base font-semibold">{tErrors('subscription_blocked_title')}</h1>
        <p>{tErrors('subscription_blocked')}</p>
        {staff.role !== 'cashier' ? (
          <Link href="/billing" className="inline-block rounded-md bg-red-700 px-3 py-1.5 text-white">
            {tErrors('subscription_blocked_cta')}
          </Link>
        ) : (
          <p className="text-xs">{tErrors('subscription_blocked_ask')}</p>
        )}
      </div>
    );
  }

  if (entitlement.state === 'pending') return <PlanLocked feature="loyalty" reason="subscription_pending" />;
  if (!entitlement.features.includes('loyalty')) {
    // a plan without loyalty: staff land on the orders board instead
    if (staff.role === 'cashier' && entitlement.features.includes('orders')) redirect('/orders');
    return <PlanLocked feature="loyalty" />;
  }

  const allPrograms = await listPrograms(merchant.id);
  const activePrograms = allPrograms.filter((program) => program.is_active);
  const programsForForms = activePrograms.length > 0 ? activePrograms : allPrograms;
  const branches = await listBranches(merchant.id);
  const activeBranches = branches.filter((branch) => branch.is_active);
  // a cashier is tied to one branch; an owner or a manager picks one when the shop has several
  const picked = (params.branch ?? '').trim();
  const branchChoice =
    staff.branch_id ?? (activeBranches.some((branch) => branch.id === picked) ? picked : activeBranches.length === 1 ? activeBranches[0].id : null);
  const branchName = branches.find((branch) => branch.id === branchChoice)?.name ?? null;
  const needsBranchPicker = staff.role !== 'cashier' && activeBranches.length > 1;
  const phoneExample = phonePlaceholder(merchant.country);

  const customer = query
    ? (await findCustomerByPhone(merchant.id, query)) ?? (await findCustomerByCardCode(merchant.id, query))
    : null;
  const cards = customer ? await listCustomerCards(merchant.id, customer.id) : [];
  // rewards the guest used on orders: held ones can't be spent here as well
  const rewardInfo = new Map(
    await Promise.all(
      cards.map(async (card) => [card.id, { held: await heldOnCard(card.id), orders: await recentRewardOrders(merchant.id, card.id) }] as const)
    )
  );
  const transactions = customer ? await listCardTransactions(merchant.id, cards.map((card) => card.id), 6) : [];
  // A guest who lost their card's link gets it again from here, on WhatsApp to the
  // number on file: the cashier sees who is asking, which the public page can't.
  const cardWithCode = cards.find((card) => card.card_code);
  const waNumber = customer ? guestWhatsapp(merchant.country, customer.phone) : '';
  const cardLink =
    cardWithCode && waNumber
      ? `https://wa.me/${waNumber}?text=${encodeURIComponent(t('cardWhatsappText', { shop: merchant.name, link: `${publicAppUrl()}/card/${cardWithCode.card_code}` }))}`
      : null;

  let flash: { tone: 'ok' | 'error'; text: string } | null = null;
  if (msg === 'ok') {
    if (params.op === 'earn') {
      const points = Number(params.p ?? 0);
      const stamps = Number(params.s ?? 0);
      const welcome = Number(params.w ?? 0);
      const base = stamps > 0 && points === 0 ? t('opEarnStamps') : t('opEarnPoints', { points });
      flash = { tone: 'ok', text: welcome > 0 ? `${base} · ${t('opWelcome', { points: welcome })}` : base };
    } else if (params.op === 'redeem') {
      flash = { tone: 'ok', text: t('opRedeem') };
    } else {
      flash = { tone: 'ok', text: t('done') };
    }
  } else if (msg === 'errors.too_soon') {
    flash = { tone: 'error', text: tErrors('too_soon_wait', { minutes: Number(params.m ?? 0) }) };
  } else if (msg?.startsWith('errors.')) {
    flash = { tone: 'error', text: tErrors(msg.replace('errors.', '') as never) };
  } else if (msg?.startsWith('customers.')) {
    flash = { tone: 'error', text: tCustomers(msg.replace('customers.', '') as never) };
  }

  const approvalCardId = params.approve ?? null;
  const pendingAmount = Number(params.amount ?? 0);
  const pendingInvoice = (params.invoice ?? '').trim();
  const approvalMax = Number(params.max ?? 0);

  return (
    <div className="mx-auto w-full max-w-2xl space-y-4 pb-10">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h1 className="page-title">{t('title')}</h1>
          <p className="page-subtitle">
            {merchant.name} · {t('branch')}: {branchName ?? t('noBranch')}
          </p>
        </div>
        <InstallPrompt label={t('install')} hint={t('installHint')} />
      </div>

      {flash ? (
        <p
          className={
            flash.tone === 'ok'
              ? 'rounded-xl bg-emerald-50 px-4 py-3 text-base font-medium text-emerald-900'
              : 'rounded-xl bg-red-50 px-4 py-3 text-base font-medium text-red-900'
          }
          role="status"
        >
          {flash.text}
        </p>
      ) : null}

      {needsBranchPicker ? (
        <section className="space-y-2 rounded-xl border bg-background p-3">
          <form action="/cashier" method="get" className="flex items-end gap-2">
            <input type="hidden" name="q" value={query} />
            <div className="field flex-1">
              <Label htmlFor="branch-picker">{t('branch')}</Label>
              <select
                id="branch-picker"
                name="branch"
                defaultValue={branchChoice ?? ''}
                data-testid="branch-picker"
                className="h-11 w-full rounded-md border bg-background px-2 text-base"
              >
                {branchChoice ? null : <option value="">{t('chooseBranch')}</option>}
                {activeBranches.map((branch) => (
                  <option key={branch.id} value={branch.id}>
                    {branch.name}
                  </option>
                ))}
              </select>
            </div>
            <Button type="submit" variant="secondary" className="h-11">
              {t('chooseBranchAction')}
            </Button>
          </form>
          {branchChoice ? null : <p className="text-xs text-amber-800">{t('chooseBranchHint')}</p>}
        </section>
      ) : null}

      <section className="space-y-3 rounded-xl border bg-background p-3">
        <form action="/cashier" method="get" className="flex gap-2">
          <input type="hidden" name="branch" value={branchChoice ?? ''} />
          <Input
            name="q"
            defaultValue={query}
            placeholder={t('phoneOrCodeExample', { example: phoneExample })}
            aria-label={t('phoneOrCode')}
            inputMode="search"
            autoComplete="off"
            dir="ltr"
            className="h-14 flex-1 text-lg"
          />
          <Button type="submit" className="h-14 px-6 text-base">
            {tCommon('search')}
          </Button>
        </form>

        <CardScanner
          label={t('scan')}
          title={t('scanTitle')}
          hint={t('scanHint')}
          starting={t('scanStarting')}
          permissionTitle={t('scanPermissionTitle')}
          permissionHint={t('scanPermissionHint')}
          cameraTitle={t('scanCameraTitle')}
          cameraHint={t('scanCameraHint')}
          cancel={t('scanCancel')}
        />

        <p className="text-center text-xs text-muted-foreground">{t('searchHint')}</p>
      </section>

      {query && !customer ? (
        <section className="space-y-3 rounded-xl border bg-background p-4">
          <div>
            <h2 className="text-base font-semibold">{t('enrollTitle')}</h2>
            <p className="text-xs text-muted-foreground">{t('newCustomerHint')}</p>
          </div>
          <form action={createCustomerAndCard} className="space-y-2">
            <input type="hidden" name="q" value={query} />
<input type="hidden" name="branch_id" value={branchChoice ?? ''} />
            <div className="field">
              <Label htmlFor="customer-name">{t('customerName')}</Label>
              <Input id="customer-name" name="full_name" required className="h-14 text-base" />
            </div>
            <div className="field">
              <Label htmlFor="customer-phone">{tCommon('phone')}</Label>
              <Input
                id="customer-phone"
                name="phone"
                defaultValue={query}
                placeholder={phoneExample}
                dir="ltr"
                required
                inputMode="tel"
                className="h-14 text-base"
              />
            </div>
            {programsForForms.length > 1 ? (
              <div className="field">
                <Label htmlFor="program-select">{t('programSelect')}</Label>
                <select
                  id="program-select"
                  name="program_id"
                  className="h-12 w-full rounded-md border border-input bg-transparent px-3 text-base"
                  defaultValue={programsForForms[0]?.id}
                >
                  {programsForForms.map((program) => (
                    <option key={program.id} value={program.id}>
                      {program.name}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}
            <SubmitButton className="h-14 w-full text-base">{t('createCustomer')}</SubmitButton>
          </form>
        </section>
      ) : null}

      {customer ? (
        <>
          <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-background p-4">
            <div className="min-w-0">
              <p className="truncate text-lg font-semibold">{customer.full_name}</p>
              <p dir="ltr" className="num text-sm text-muted-foreground">
                {customer.phone}
              </p>
            </div>
            {cardLink ? (
              <a
                href={cardLink}
                target="_blank"
                rel="noopener noreferrer"
                data-testid="send-card-whatsapp"
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-600 px-3 py-2 text-sm font-semibold text-emerald-700 hover:bg-emerald-50"
              >
                <MessageCircle className="h-4 w-4" />
                {t('sendCardWhatsapp')}
              </a>
            ) : null}
            <div className="flex gap-5 text-sm">
              <div>
                <p className="text-xs text-muted-foreground">{tCustomers('visits')}</p>
                <p className="num font-medium">{formatNumber(customer.total_visits)}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">{tCustomers('spent')}</p>
                <p className="num font-medium">{formatMoney(customer.total_spent, merchant.currency)}</p>
              </div>
            </div>
          </section>

          {cards.length === 0 ? (
            <section className="space-y-3 rounded-xl border bg-background p-4">
              <p className="text-sm text-muted-foreground">{t('noCards')}</p>
              <form action={issueCardAction} className="space-y-2">
                <input type="hidden" name="q" value={query} />
<input type="hidden" name="branch_id" value={branchChoice ?? ''} />
                <input type="hidden" name="customer_id" value={customer.id} />
                {programsForForms.length > 1 ? (
                  <select
                    name="program_id"
                    className="h-12 w-full rounded-md border border-input bg-transparent px-3 text-base"
                    defaultValue={programsForForms[0]?.id}
                  >
                    {programsForForms.map((program) => (
                      <option key={program.id} value={program.id}>
                        {program.name}
                      </option>
                    ))}
                  </select>
                ) : null}
                <SubmitButton className="h-14 w-full text-base">{t('issueCard')}</SubmitButton>
              </form>
            </section>
          ) : null}

          {cards.map((card) => {
            const isStamps = card.program_type === 'stamps';
            const required = card.stamps_required ?? 0;
            const program = allPrograms.find((item) => item.id === card.program_id);
            const rewards = (program?.rewards ?? []).filter((reward) => reward.is_active && reward.cost_points > 0);
            const info = rewardInfo.get(card.id);
            const freeStamps = card.stamps - (info?.held.stamps ?? 0);
            const freePoints = card.points - (info?.held.points ?? 0);
            const stampAffordable = required > 0 && freeStamps >= required;

            const rewardRows: { id: string | null; title: string; costText: string; disabled: boolean; short: string | null }[] = isStamps
              ? required > 0
                ? [
                    {
                      id: null,
                      title: card.reward_title ?? t('reward'),
                      costText: t('rewardCostStamps', { stamps: required }),
                      disabled: !stampAffordable,
                      short: stampAffordable ? null : t('needMoreStamps', { n: required - freeStamps }),
                    },
                  ]
                : []
              : rewards.length > 0
                ? rewards.map((reward) => ({
                    id: reward.id,
                    title: reward.title,
                    costText: t('rewardCostPoints', { points: reward.cost_points }),
                    disabled: freePoints < reward.cost_points,
                    short: freePoints < reward.cost_points ? t('needMorePoints', { n: reward.cost_points - freePoints }) : null,
                  }))
                : card.reward_cost_points > 0
                  ? [
                      {
                        id: null,
                        title: card.reward_title ?? t('reward'),
                        costText: t('rewardCostPoints', { points: card.reward_cost_points }),
                        disabled: freePoints < card.reward_cost_points,
                        short: freePoints < card.reward_cost_points ? t('needMorePoints', { n: card.reward_cost_points - freePoints }) : null,
                      },
                    ]
                  : [];

            return (
              <section key={card.id} className="space-y-3 rounded-xl border bg-background p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-medium">{card.program_name ?? t('program')}</p>
                    <p dir="ltr" className="num text-xs text-muted-foreground">
                      {card.card_number}
                    </p>
                  </div>
                  <Badge variant={card.status === 'active' ? 'success' : 'secondary'}>
                    {card.status === 'active' ? tCommon('active') : tCommon('inactive')}
                  </Badge>
                </div>

                {info && info.orders.length > 0 ? (
                  <div className="space-y-1 rounded-lg border border-violet-200 bg-violet-50 p-3 text-sm text-violet-900" data-testid="cashier-reward-orders">
                    {info.orders.map((order) => (
                      <p key={order.id} className="font-medium">
                        {t('rewardOrder', {
                          title: order.reward_title,
                          cost: order.reward_stamps ? t('rewardOrderStamps', { n: order.reward_stamps }) : t('rewardOrderPoints', { n: order.reward_points }),
                          n: order.order_number,
                        })}{' '}
                        <span className={`rounded-full px-2 py-0.5 text-[11px] ${order.reward_status === 'held' ? 'bg-amber-100 text-amber-900' : 'bg-emerald-100 text-emerald-900'}`}>
                          {t(order.reward_status === 'held' ? 'rewardHeld' : 'rewardSpent')}
                        </span>
                      </p>
                    ))}
                    {(info.held.points || info.held.stamps) ? (
                      <p className="text-xs">
                        {t('rewardAvailable', { n: isStamps ? freeStamps : freePoints, unit: isStamps ? t('stamps') : tCommon('points') })}
                      </p>
                    ) : null}
                  </div>
                ) : null}

                <div className="rounded-lg bg-muted/50 p-3 text-center">
                  <p className="text-xs text-muted-foreground">{t('cardCurrent')}</p>
                  <p className="num text-3xl font-bold" dir="ltr">
                    {isStamps ? `${card.stamps} / ${required}` : formatNumber(card.points)}
                  </p>
                  <p className="text-xs text-muted-foreground">{isStamps ? t('stamps') : tCommon('points')}</p>
                  {isStamps && required > 0 ? (
                    <div className="mt-2 flex flex-wrap justify-center gap-1.5">
                      {Array.from({ length: Math.min(required, 20) }).map((_, index) => (
                        <span
                          key={index}
                          className={
                            index < card.stamps
                              ? 'h-3.5 w-3.5 rounded-full bg-primary'
                              : 'h-3.5 w-3.5 rounded-full border border-muted-foreground/30'
                          }
                        />
                      ))}
                    </div>
                  ) : null}
                </div>

                <form action={addOperationAction} className="space-y-2">
                  <input type="hidden" name="q" value={query} />
<input type="hidden" name="branch_id" value={branchChoice ?? ''} />
                  <input type="hidden" name="card_id" value={card.id} />
                  <div className="grid grid-cols-2 gap-2">
                    <div className="field">
                      <Label htmlFor={`amount-${card.id}`}>{isStamps ? t('amountForStamps') : t('amount')}</Label>
                      <Input
                        id={`amount-${card.id}`}
                        name="amount"
                        type="number"
                        inputMode="decimal"
                        step="0.01"
                        min="0"
                        dir="ltr"
                        required={!isStamps}
                        className="h-14 text-lg"
                      />
                    </div>
                    <div className="field">
                      <Label htmlFor={`invoice-${card.id}`}>
                        {card.invoice_required ? t('invoiceNumber') : t('invoiceOptional')}
                      </Label>
                      <Input
                        id={`invoice-${card.id}`}
                        name="invoice_number"
                        dir="ltr"
                        required={card.invoice_required}
                        className="h-14 text-lg"
                      />
                    </div>
                  </div>
                  <div className="field">
                    <Label htmlFor={`note-${card.id}`}>
                      {t('note')} <span className="hint-text">({tCommon('optional')})</span>
                    </Label>
                    <Input id={`note-${card.id}`} name="note" className="h-12" />
                  </div>
                  <SubmitButton className="h-14 w-full text-base">
                    {isStamps ? t('addStamp') : t('addOperation')}
                  </SubmitButton>
                </form>

                {approvalCardId === card.id ? (
                  <div className="space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-amber-950">
                    <p className="text-sm font-semibold">{t('managerApproval')}</p>
                    <p className="text-xs">{t('managerApprovalHint', { max: formatMoney(approvalMax, merchant.currency) })}</p>
                    <p className="num text-xs font-medium">
                      {t('pendingOperation')}: {formatMoney(pendingAmount, merchant.currency)}
                      {pendingInvoice ? ` · ${pendingInvoice}` : ''}
                    </p>
                    <form action={addOperationAction} className="space-y-2">
                      <input type="hidden" name="q" value={query} />
<input type="hidden" name="branch_id" value={branchChoice ?? ''} />
                      <input type="hidden" name="card_id" value={card.id} />
                      <input type="hidden" name="amount" value={pendingAmount} />
                      <input type="hidden" name="invoice_number" value={pendingInvoice} />
                      <Input
                        name="approval_email"
                        type="email"
                        dir="ltr"
                        required
                        placeholder={t('managerEmail')}
                        aria-label={t('managerEmail')}
                        className="h-12 bg-white"
                      />
                      <Input
                        name="approval_password"
                        type="password"
                        dir="ltr"
                        required
                        placeholder={t('managerPassword')}
                        aria-label={t('managerPassword')}
                        className="h-12 bg-white"
                      />
                      <SubmitButton className="h-12 w-full text-base">{t('approveAndAdd')}</SubmitButton>
                    </form>
                  </div>
                ) : null}

                <div className="space-y-2">
                  <p className="text-xs font-medium text-muted-foreground">{t('availableRewards')}</p>
                  {rewardRows.length === 0 ? (
                    <p className="text-xs text-muted-foreground">{t('noRewards')}</p>
                  ) : (
                    rewardRows.map((row) => {
                      const confirming = params.redeem === card.id && (params.reward ?? '') === (row.id ?? '');
                      return (
                        <div key={row.id ?? row.title} className="rounded-lg border p-2">
                          <div className="flex items-center justify-between gap-2">
                            <div>
                              <p className="text-sm font-medium">{row.title}</p>
                              <p className="text-xs text-muted-foreground">{row.costText}</p>
                            </div>
                            {confirming ? null : row.short ? (
                              // not reachable yet: say how far, instead of offering a reward that can't be given
                              <span data-testid="reward-short" className="shrink-0 rounded-md bg-muted px-3 py-2 text-xs font-medium text-muted-foreground">
                                {row.short}
                              </span>
                            ) : (
                              <form action="/cashier" method="get">
                                <input type="hidden" name="q" value={query} />
                                <input type="hidden" name="branch" value={branchChoice ?? ''} />
                                <input type="hidden" name="redeem" value={card.id} />
                                {row.id ? <input type="hidden" name="reward" value={row.id} /> : null}
                                <Button
                                  type="submit"
                                  variant="outline"
                                  className="h-12 px-4 text-sm"
                                  disabled={row.disabled}
                                >
                                  {t('redeem')}
                                </Button>
                              </form>
                            )}
                          </div>

                          {confirming ? (
                            <div className="mt-2 space-y-2 rounded-md bg-amber-50 p-2 text-amber-950">
                              <p className="text-sm font-semibold">{t('confirmRedeemTitle')}</p>
                              <p className="text-sm">
                                {t('confirmRedeemBody', { cost: row.costText, name: customer.full_name })}
                              </p>
                              <div className="flex gap-2">
                                <form action={redeemAction} className="flex-1">
                                  <input type="hidden" name="q" value={query} />
<input type="hidden" name="branch_id" value={branchChoice ?? ''} />
                                  <input type="hidden" name="card_id" value={card.id} />
                                  {row.id ? <input type="hidden" name="reward_id" value={row.id} /> : null}
                                  <SubmitButton className="h-12 w-full text-base">{t('confirmRedeemYes')}</SubmitButton>
                                </form>
                                <Button asChild variant="outline" className="h-12 flex-1 bg-white">
                                  <Link href={`/cashier?q=${encodeURIComponent(query)}${branchChoice ? `&branch=${branchChoice}` : ''}`}>{tCommon('cancel')}</Link>
                                </Button>
                              </div>
                            </div>
                          ) : null}
                        </div>
                      );
                    })
                  )}
                </div>

                {staff.role !== 'cashier' && !isStamps ? (
                  <form action={adjustPointsAction} className="flex items-end gap-2 border-t pt-3">
                    <input type="hidden" name="q" value={query} />
<input type="hidden" name="branch_id" value={branchChoice ?? ''} />
                    <input type="hidden" name="card_id" value={card.id} />
                    <div className="field flex-1">
                      <Label htmlFor={`adjust-${card.id}`}>{t('adjust')}</Label>
                      <Input
                        id={`adjust-${card.id}`}
                        name="points"
                        type="number"
                        step="1"
                        dir="ltr"
                        required
                        className="h-12"
                      />
                    </div>
                    <SubmitButton variant="outline" className="h-12 px-5">
                      {tCommon('save')}
                    </SubmitButton>
                  </form>
                ) : null}
              </section>
            );
          })}

          {transactions.length > 0 ? (
            <section className="space-y-2 rounded-xl border bg-background p-4">
              <h2 className="text-sm font-semibold">{t('lastOperationsShort')}</h2>
              {transactions.map((tx) => (
                <div key={tx.id} className="flex items-center justify-between gap-3 border-b pb-1.5 text-sm last:border-0">
                  <span className="text-xs text-muted-foreground">{formatDateTime(tx.created_at, locale, merchant.timezone)}</span>
                  <span className="num text-xs">{formatMoney(tx.amount, merchant.currency)}</span>
                  <Badge variant={tx.points >= 0 && tx.stamps >= 0 ? 'success' : 'destructive'}>
                    <span dir="ltr" className="num">
                      {tx.stamps !== 0
                        ? `${tx.stamps > 0 ? '+' : ''}${tx.stamps} ★`
                        : tx.points > 0
                          ? `+${tx.points}`
                          : tx.points}
                    </span>
                  </Badge>
                </div>
              ))}
            </section>
          ) : null}
        </>
      ) : null}
    </div>
  );
}

/** The customer's number as wa.me wants it: digits with the country code. */
function guestWhatsapp(country: string | null | undefined, phone: string | null | undefined): string {
  const digits = String(phone ?? '').replace(/\D/g, '');
  if (!digits) return '';
  const dial = phoneRule(country).dial;
  if (digits.startsWith('00')) return digits.slice(2);
  if (dial && digits.startsWith(dial) && digits.length > 9) return digits;
  if (digits.startsWith('0')) return `${dial}${digits.slice(1)}`;
  return `${dial}${digits}`;
}
