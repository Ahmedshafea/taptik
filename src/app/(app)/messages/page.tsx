import { getLocale, getTranslations } from 'next-intl/server';
import { requireRole } from '@/lib/auth';
import { formatDateTime } from '@/lib/format';
import { walletLive, getWalletState } from '@/lib/wallet/config';
import { pushConfigured } from '@/lib/push';
import {
  BODY_MAX,
  HEADER_MAX,
  listCampaigns,
  messageQuota,
  NOTIFY_MAX_PER_24H,
  recipientCount,
  AWAY_MAX_DAYS,
  AWAY_MIN_DAYS,
  WINBACK_GAP_DAYS,
  WINBACK_HOUR,
} from '@/lib/wallet/messages';
import { getAppSettings } from '@/lib/repo';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { saveWinbackAction, sendWalletMessageAction } from './actions';
import { featureBlockReason } from '@/lib/billing/entitlements';
import { PlanLocked } from '@/components/plan-locked';

export const dynamic = 'force-dynamic';

export default async function MessagesPage({
  searchParams,
}: {
  searchParams: Promise<{ msg?: string; n?: string; reset?: string }>;
}) {
  const sp = await searchParams;
  const { merchant } = await requireRole(['owner', 'manager']);
  const planLock = await featureBlockReason(merchant.id, 'loyalty');
  if (planLock) return <PlanLocked feature="loyalty" reason={planLock} />;
  const t = await getTranslations('messages');
  const locale = await getLocale();
  const when = (iso: string) =>
    new Intl.DateTimeFormat(locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', {
      weekday: 'short',
      hour: '2-digit',
      minute: '2-digit',
      timeZone: merchant.timezone,
    }).format(new Date(iso));

  // messages go out by Wallet (once it's live), by the card's notifications, or both
  const live = await walletLive();
  const canSend = live || pushConfigured();
  // the shop should never be told "nothing can be sent" without being told why: two
  // different things stop it, and they need two different fixes
  const wallet = await getWalletState();
  const offReason = canSend ? null : !wallet.configured ? t('whyNoWallet') : t('whyWalletButtonOff');
  // until Google Wallet is live the page speaks of notifications only
  const w = (key: 'subtitle' | 'needWallet' | 'noRecipients' | 'winbackHint' | 'winbackAwayNow' | 'winbackWaitsWallet' | 'planFeature' | 'rule', values?: Record<string, string | number>) =>
    live ? t(key, values) : t(`${key}NoWallet`, values);
  const quota = await messageQuota(merchant.id);
  const recipients = await recipientCount(merchant.id);
  const campaigns = await listCampaigns(merchant.id);
  const { winback } = await getAppSettings(merchant.id);
  const awayNow = await recipientCount(merchant.id, winback.days);

  let banner: { text: string; tone: 'ok' | 'bad' } | null = null;
  if (sp.msg === 'sent') banner = { text: t('sent', { n: Number(sp.n ?? 0) }), tone: 'ok' };
  if (sp.msg === 'limit_reached') {
    banner = {
      text: t('limitReached', { max: NOTIFY_MAX_PER_24H, when: sp.reset ? when(sp.reset) : '' }),
      tone: 'bad',
    };
  }
  if (sp.msg === 'invalid') banner = { text: t('invalid', { h: HEADER_MAX, b: BODY_MAX }), tone: 'bad' };
  if (sp.msg === 'not_configured') banner = { text: w('needWallet'), tone: 'bad' };
  if (sp.msg === 'plan_feature') banner = { text: w('planFeature'), tone: 'bad' };
  if (sp.msg === 'subscription_blocked') banner = { text: t('subscriptionBlocked'), tone: 'bad' };
  if (sp.msg === 'no_recipients') banner = { text: w('noRecipients'), tone: 'bad' };
  if (sp.msg === 'winback_saved') banner = { text: t('winbackSaved'), tone: 'ok' };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="page-title">{t('title')}</h1>
        <p className="page-subtitle">{w('subtitle')}</p>
      </div>

      {banner ? (
        <div
          data-testid="message-banner"
          className={`rounded-lg border p-3 text-sm ${banner.tone === 'ok' ? 'border-emerald-200 bg-emerald-50 text-emerald-900' : 'border-red-200 bg-red-50 text-red-900'}`}
        >
          {banner.text}
        </div>
      ) : null}

      {!canSend ? (
        <div data-testid="wallet-off" className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm leading-relaxed text-amber-900">
          <p className="font-medium">{offReason}</p>
          <p className="mt-1 text-xs">{w('needWallet')}</p>
        </div>
      ) : (
        <>
          <Card>
            <CardContent className="space-y-1 p-4 text-sm">
              <p data-testid="quota" className="font-medium">
                {t('quota', { remaining: quota.remaining, max: quota.max })}
              </p>
              <p className="text-xs text-muted-foreground">
                {quota.used > 0 && quota.resetsAt
                  ? t('quotaUsed', { used: quota.used, when: when(quota.resetsAt) })
                  : t('quotaFresh')}
              </p>
              <p className="text-xs text-muted-foreground">{w('rule')}</p>
              <p className="num text-xs text-muted-foreground">{t('recipients', { n: recipients })}</p>
            </CardContent>
          </Card>

          {recipients === 0 ? (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">{w('noRecipients')}</div>
          ) : (
            <Card>
              <CardContent className="p-4">
                <form action={sendWalletMessageAction} className="space-y-3" data-testid="message-form">
                  <label className="block text-xs text-muted-foreground">
                    {t('header')}
                    <Input name="header" maxLength={HEADER_MAX} required className="mt-1" />
                  </label>
                  <label className="block text-xs text-muted-foreground">
                    {t('body')}
                    <Textarea name="body" maxLength={BODY_MAX} rows={3} required className="mt-1" />
                  </label>
                  <fieldset className="space-y-1.5 text-sm" data-testid="message-audience">
                    <legend className="mb-1 text-xs text-muted-foreground">{t('audience')}</legend>
                    <label className="flex items-center gap-2">
                      <input type="radio" name="audience" value="all" defaultChecked />
                      {t('audienceAll', { n: recipients })}
                    </label>
                    <label className="flex flex-wrap items-center gap-2">
                      <input type="radio" name="audience" value="away" />
                      {t('audienceAwayBefore')}
                      <Input name="away_days" type="number" inputMode="numeric" min={AWAY_MIN_DAYS} max={AWAY_MAX_DAYS} defaultValue={winback.days} className="h-8 w-20" />
                      {t('audienceAwayAfter')}
                    </label>
                  </fieldset>
                  <label className="flex items-center gap-2 text-sm">
                    <input type="checkbox" name="notify" defaultChecked />
                    {t('notify')}
                  </label>
                  <Button type="submit">{t('send')}</Button>
                </form>
              </CardContent>
            </Card>
          )}
        </>
      )}

      <Card id="winback" className="scroll-mt-20" data-testid="winback">
        <CardHeader>
          <CardTitle className="text-base">{t('winbackTitle')}</CardTitle>
          <p className="text-xs leading-relaxed text-muted-foreground">{w('winbackHint', { hour: WINBACK_HOUR, gap: WINBACK_GAP_DAYS })}</p>
        </CardHeader>
        <CardContent>
          <form action={saveWinbackAction} className="space-y-3">
            <label className="flex items-center gap-2 text-sm font-medium">
              <input type="checkbox" name="winback_enabled" defaultChecked={winback.enabled} data-testid="winback-enabled" />
              {t('winbackOn')}
            </label>
            <label className="flex flex-wrap items-center gap-2 text-sm">
              {t('winbackDaysBefore')}
              <Input name="winback_days" type="number" inputMode="numeric" min={AWAY_MIN_DAYS} max={AWAY_MAX_DAYS} defaultValue={winback.days} className="h-8 w-20" />
              {t('winbackDaysAfter')}
            </label>
            <label className="block text-xs text-muted-foreground">
              {t('header')}
              <Input name="winback_header" maxLength={HEADER_MAX} defaultValue={winback.header} required className="mt-1" />
            </label>
            <label className="block text-xs text-muted-foreground">
              {t('body')}
              <Textarea name="winback_body" maxLength={BODY_MAX} rows={2} defaultValue={winback.body} required className="mt-1" />
            </label>
            <p className="num text-xs text-muted-foreground" data-testid="winback-away">{w('winbackAwayNow', { n: awayNow, days: winback.days })}</p>
            {!canSend ? <p className="text-xs text-amber-800">{t('winbackNotSending')}</p> : null}
            <Button type="submit">{t('winbackSave')}</Button>
          </form>
        </CardContent>
      </Card>

      {campaigns.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">{t('history')}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {campaigns.map((c) => (
              <div key={c.id} className="border-b pb-3 text-sm last:border-0">
                <p className="font-medium">
                  {c.header}
                  {c.kind === 'winback' ? <span className="ms-2 rounded-full bg-sky-50 px-2 py-0.5 text-[11px] font-semibold text-sky-800">{t('autoTag')}</span> : null}
                </p>
                <p className="text-xs text-muted-foreground">{c.body}</p>
                <p className="num mt-1 text-[11px] text-muted-foreground">
                  {formatDateTime(c.created_at, locale, merchant.timezone)} · {t('delivered', { sent: c.sent, total: c.total })}
                  {c.queued > 0 ? ` · ${t('pending', { n: c.queued })}` : ''}
                  {c.failed > 0 ? ` · ${t('failedCount', { n: c.failed })}` : ''}
                  {c.notify ? '' : ` · ${t('noNotify')}`}
                  {c.audience_days ? ` · ${t('awayTag', { days: c.audience_days })}` : ''}
                </p>
                {c.failed > 0 && c.last_error ? (
                  <p dir="ltr" className="mt-1 rounded bg-red-50 px-2 py-1 text-[11px] leading-relaxed text-red-900">
                    {t('lastError', { error: c.last_error })}
                  </p>
                ) : null}
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
