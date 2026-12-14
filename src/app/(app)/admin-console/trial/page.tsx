import Link from 'next/link';
import { getLocale, getTranslations } from 'next-intl/server';
import { requirePlatformAdmin } from '@/lib/auth';
import { listPlans, planLabel } from '@/lib/billing/entitlements';
import { getBillingConfig } from '@/lib/platform-config';
import { listMerchantsOverview, listPlansAdmin } from '@/lib/repo';
import { PLAN_CURRENCIES } from '@/lib/plan-currencies';
import { shopState } from '@/lib/shop-state';
import { trialTexts } from '@/lib/trial-copy';
import { resolveTrial } from '@/lib/billing/trial';
import { getLandingTexts } from '@/lib/landing-content';
import { formatDate, formatNumber } from '@/lib/format';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ConfirmSubmit } from '@/components/confirm-submit';
import { endTrialAction, extendTrialsAction, giveTrialsAction, saveTrialSettingsAction } from './actions';
import { PlansTrialEditor } from './plans-trial-editor';

export const dynamic = 'force-dynamic';

const field = 'h-9 rounded-md border bg-background px-2.5 text-sm';
const button = 'h-9 rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground';
const ghost = 'h-8 rounded-md border px-2.5 text-xs font-medium hover:bg-muted';

/** Everything about the free trial in one place: new sign-ups, existing shops, running trials. */
export default async function AdminTrialPage({ searchParams }: { searchParams: Promise<{ msg?: string }> }) {
  const { staff } = await requirePlatformAdmin();
  const full = staff.admin_role === 'full';
  const sp = await searchParams;
  const t = await getTranslations('admin');
  const tLanding = await getTranslations('landing');
  const locale = await getLocale();
  const [allPlans, shownPlans, rules, merchants, landing] = await Promise.all([
    listPlansAdmin([...PLAN_CURRENCIES]),
    listPlans(),
    getBillingConfig(),
    listMerchantsOverview(),
    getLandingTexts(locale),
  ]);
  // the platform trial and each plan's override, resolved by the one rule the sign-up uses
  const platformTrial = { enabled: rules.trialEnabled, days: rules.trialDays };
  const enabled = platformTrial.enabled;
  const rows = allPlans.map((plan) => ({
    id: plan.id,
    name: planLabel(plan, locale),
    hidden: !plan.is_active,
    override: plan.trial_days,
    resolved: resolveTrial(platformTrial, plan.trial_days),
  }));

  // what visitors see right now, from the same code as the home page
  const effect = trialTexts(shownPlans, platformTrial, tLanding as never);
  const now = Date.now();
  const shops = merchants.map((merchant) => ({ merchant, state: shopState(merchant, rules.graceDays, now) }));
  const count = (states: string[]) => shops.filter((shop) => states.includes(shop.state)).length;
  const trials = shops
    .filter((shop) => shop.merchant.sub_status === 'trialing' && !shop.merchant.archived_at)
    .map((shop) => ({ ...shop, end: shop.merchant.sub_trial_ends_at }))
    .sort((a, b) => String(a.end).localeCompare(String(b.end)));
  const candidates = shops.filter((shop) => ['pending', 'ended', 'grace', 'stopped'].includes(shop.state));
  const planName = (id: string | null) => {
    const plan = allPlans.find((row) => row.id === id);
    return plan ? planLabel(plan, locale) : id ?? '—';
  };
  const msg = sp.msg ?? '';
  const msgNumber = Number(msg.split('_')[1] ?? 0);
  const msgText = msg.startsWith('given_')
    ? t('trialMsg.given', { n: msgNumber })
    : msg.startsWith('extended_')
      ? t('trialMsg.extended', { n: msgNumber })
      : msg && t.has(`trialMsg.${msg}` as never)
        ? t(`trialMsg.${msg}` as never)
        : null;
  const okMsg = ['saved_on', 'saved_off', 'ended'].includes(msg) || msg.startsWith('given_') || msg.startsWith('extended_');

  return (
    <div className="space-y-5" data-testid="trial-page">
      <div>
        <h1 className="page-title">{t('trialTitle')}</h1>
        <p className="page-subtitle">{t('trialSubtitle')}</p>
      </div>

      {msgText ? (
        <p data-testid="trial-msg" data-msg={msg} className={`rounded-lg border p-3 text-sm ${okMsg ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-red-200 bg-red-50 text-red-800'}`}>
          {msgText}
        </p>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-3">
        <div className={`rounded-xl border p-4 ${enabled ? 'border-emerald-200 bg-emerald-50' : 'bg-card'}`} data-testid="trial-status" data-on={enabled ? '1' : '0'}>
          <p className="text-xs text-muted-foreground">{t('trialForNew')}</p>
          <p className="mt-1 text-lg font-bold">{enabled ? t('trialOnShort') : t('trialOffShort')}</p>
          <p className="text-xs text-muted-foreground" data-testid="trial-platform-effect">
            {enabled ? t('trialPlatformOn', { n: platformTrial.days }) : t('trialPlatformOff')}
          </p>
        </div>
        <div className="rounded-xl border bg-card p-4">
          <p className="text-xs text-muted-foreground">{t('trialRunning')}</p>
          <p className="num mt-1 text-lg font-bold">{formatNumber(trials.length)}</p>
          <p className="text-xs text-muted-foreground">{t('trialEndingSoon', { n: trials.filter((row) => row.end && new Date(row.end).getTime() - now < 3 * 86_400_000).length })}</p>
        </div>
        <div className="rounded-xl border bg-card p-4">
          <p className="text-xs text-muted-foreground">{t('trialEffect')}</p>
          <p className="mt-1 text-sm font-semibold" data-testid="trial-effect-cta">{landing.cta || effect.cta}</p>
          <p className="text-xs text-muted-foreground">{landing.heroNote || effect.heroNote}</p>
          <p className="mt-1 flex gap-3 text-xs">
            <Link href="/" target="_blank" className="text-primary hover:underline">{t('trialSeeHome')}</Link>
            {landing.cta ? <Link href="/admin-console/landing" className="text-amber-700 hover:underline">{t('trialCtaOverridden')}</Link> : null}
          </p>
        </div>
      </div>

      {/* new sign-ups */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t('trialNewTitle')}</CardTitle>
        </CardHeader>
        <CardContent>
          {full ? (
            <form action={saveTrialSettingsAction} className="space-y-4" data-testid="trial-settings">
              <PlansTrialEditor rows={rows} platform={platformTrial} />
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="flex flex-col gap-1 text-xs font-medium">
                  {t('trialScope')}
                  <select name="trial_scope" defaultValue={rules.trialScope} className={field}>
                    <option value="plan">{t('trialScopePlan')}</option>
                    <option value="all">{t('trialScopeAll')}</option>
                  </select>
                </label>
                <label className="flex flex-col gap-1 text-xs font-medium">
                  {t('trialLimits')}
                  <select name="trial_limits" defaultValue={rules.trialLimits} className={field}>
                    <option value="plan">{t('trialLimitsPlan')}</option>
                    <option value="none">{t('trialLimitsNone')}</option>
                  </select>
                </label>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <button type="submit" className={button}>{t('trialSave')}</button>
                <p className="hint-text">{t('trialSaveHelp')}</p>
              </div>
            </form>
          ) : (
            <p className="text-sm text-muted-foreground">{t('fullOnly')}</p>
          )}
        </CardContent>
      </Card>

      {/* existing shops: changing a shop's subscription is for full admins only */}
      {full ? (
      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t('trialGiveTitle')}</CardTitle>
        </CardHeader>
        <CardContent>
          <form action={giveTrialsAction} className="space-y-4 text-sm" data-testid="trial-give">
            <p className="hint-text">{t('trialGiveHelp')}</p>
            <fieldset className="grid gap-2 sm:grid-cols-2">
              {[
                { value: 'pending', label: t('trialGroupPending', { n: count(['pending']) }) },
                { value: 'ended', label: t('trialGroupEnded', { n: count(['ended', 'grace']) }) },
                { value: 'stopped', label: t('trialGroupStopped', { n: count(['stopped']) }) },
                { value: 'selected', label: t('trialGroupSelected') },
              ].map((option, index) => (
                <label key={option.value} className="flex items-center gap-2 rounded-lg border px-3 py-2">
                  <input type="radio" name="group" value={option.value} defaultChecked={index === 0} className="h-4 w-4" />
                  {option.label}
                </label>
              ))}
            </fieldset>
            {candidates.length > 0 ? (
              <details className="rounded-lg border">
                <summary className="cursor-pointer px-3 py-2 text-xs font-medium">{t('trialPickShops', { n: candidates.length })}</summary>
                <ul className="max-h-64 divide-y overflow-y-auto">
                  {candidates.map(({ merchant, state }) => (
                    <li key={merchant.id} className="px-3 py-1.5">
                      <label className="flex items-center gap-2 text-xs">
                        <input type="checkbox" name="shop" value={merchant.id} className="h-4 w-4" />
                        <span className="font-medium">{merchant.name}</span>
                        <span className="text-muted-foreground">· {t(`shopState.${state}`)} · {planName(merchant.sub_plan_id)}</span>
                      </label>
                    </li>
                  ))}
                </ul>
              </details>
            ) : null}
            <div className="flex flex-wrap items-end gap-2">
              <label className="flex flex-col gap-1 text-xs font-medium">
                {t('trialDays')}
                <input name="days" type="number" min={1} max={90} dir="ltr" defaultValue={rows.find((row) => row.resolved.days > 0)?.resolved.days ?? (platformTrial.days || 14)} className={`${field} w-24`} />
              </label>
              <label className="flex flex-col gap-1 text-xs font-medium">
                {t('trialOnPlan')}
                <select name="plan" defaultValue="own" className={field}>
                  <option value="own">{t('trialOwnPlan')}</option>
                  {allPlans.map((plan) => <option key={plan.id} value={plan.id}>{planLabel(plan, locale)}</option>)}
                </select>
              </label>
              <button type="submit" className={button}>{t('trialGive')}</button>
            </div>
          </form>
        </CardContent>
      </Card>

      ) : null}

      {/* running trials */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t('trialRunningTitle')}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm">
          {trials.length === 0 ? (
            <p className="text-muted-foreground">{t('trialNone')}</p>
          ) : (
            <>
              {full ? (
              <form action={extendTrialsAction} className="flex flex-wrap items-end gap-2" data-testid="trial-extend-all">
                <label className="flex flex-col gap-1 text-xs font-medium">
                  {t('trialAddDays')}
                  <input name="days" type="number" min={1} max={60} dir="ltr" defaultValue={7} className={`${field} w-20`} />
                </label>
                <button type="submit" className="h-9 rounded-md border px-3 text-sm font-medium hover:bg-muted">{t('trialExtendAll', { n: trials.length })}</button>
              </form>
              ) : null}
              <ul className="divide-y rounded-lg border" data-testid="trial-list">
                {trials.map(({ merchant, end, state }) => {
                  const left = end ? Math.ceil((new Date(end).getTime() - now) / 86_400_000) : 0;
                  return (
                    <li key={merchant.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2" data-trial-shop={merchant.id}>
                      <span>
                        <Link href={`/admin-console/merchants/${merchant.id}`} className="font-medium hover:underline">{merchant.name}</Link>
                        <span className="block text-xs text-muted-foreground">
                          {planName(merchant.sub_plan_id)} · {end ? formatDate(end, locale) : '—'} ·{' '}
                          <span className={left <= 3 ? 'font-semibold text-amber-700' : ''}>
                            {state === 'trial' ? t('daysLeftN', { n: Math.max(0, left) }) : t(`shopState.${state}`)}
                          </span>
                        </span>
                      </span>
                      {full ? (
                      <span className="flex gap-1.5">
                        <form action={extendTrialsAction}>
                          <input type="hidden" name="merchant_id" value={merchant.id} />
                          <input type="hidden" name="days" value="7" />
                          <button type="submit" className={ghost}>{t('trialPlus7')}</button>
                        </form>
                        <form action={endTrialAction}>
                          <input type="hidden" name="merchant_id" value={merchant.id} />
                          <ConfirmSubmit message={t('trialEndConfirm', { name: merchant.name })} confirmLabel={t('trialEnd')} className={`${ghost} text-destructive`}>
                            {t('trialEnd')}
                          </ConfirmSubmit>
                        </form>
                      </span>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
