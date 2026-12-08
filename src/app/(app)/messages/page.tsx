import { getLocale, getTranslations } from 'next-intl/server';
import { requireRole } from '@/lib/auth';
import { formatDateTime } from '@/lib/format';
import { getWalletState } from '@/lib/wallet/config';
import {
  BODY_MAX,
  HEADER_MAX,
  listCampaigns,
  messageQuota,
  NOTIFY_MAX_PER_24H,
  recipientCount,
} from '@/lib/wallet/messages';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { sendWalletMessageAction } from './actions';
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
  if (planLock) return <PlanLocked feature="loyalty" blocked={planLock === 'subscription_blocked'} />;
  const t = await getTranslations('messages');
  const locale = await getLocale();
  const when = (iso: string) =>
    new Intl.DateTimeFormat(locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', {
      weekday: 'short',
      hour: '2-digit',
      minute: '2-digit',
      timeZone: merchant.timezone,
    }).format(new Date(iso));

  const wallet = await getWalletState();
  const quota = await messageQuota(merchant.id);
  const recipients = await recipientCount(merchant.id);
  const campaigns = await listCampaigns(merchant.id);

  let banner: { text: string; tone: 'ok' | 'bad' } | null = null;
  if (sp.msg === 'sent') banner = { text: t('sent', { n: Number(sp.n ?? 0) }), tone: 'ok' };
  if (sp.msg === 'limit_reached') {
    banner = {
      text: t('limitReached', { max: NOTIFY_MAX_PER_24H, when: sp.reset ? when(sp.reset) : '' }),
      tone: 'bad',
    };
  }
  if (sp.msg === 'invalid') banner = { text: t('invalid', { h: HEADER_MAX, b: BODY_MAX }), tone: 'bad' };
  if (sp.msg === 'not_configured') banner = { text: t('needWallet'), tone: 'bad' };
  if (sp.msg === 'plan_feature') banner = { text: t('planFeature'), tone: 'bad' };
  if (sp.msg === 'subscription_blocked') banner = { text: t('subscriptionBlocked'), tone: 'bad' };
  if (sp.msg === 'no_recipients') banner = { text: t('noRecipients'), tone: 'bad' };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="page-title">{t('title')}</h1>
        <p className="page-subtitle">{t('subtitle')}</p>
      </div>

      {banner ? (
        <div
          data-testid="message-banner"
          className={`rounded-lg border p-3 text-sm ${banner.tone === 'ok' ? 'border-emerald-200 bg-emerald-50 text-emerald-900' : 'border-red-200 bg-red-50 text-red-900'}`}
        >
          {banner.text}
        </div>
      ) : null}

      {!wallet.configured ? (
        <div data-testid="wallet-off" className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm leading-relaxed text-amber-900">
          {t('needWallet')}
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
              <p className="text-xs text-muted-foreground">{t('rule')}</p>
              <p className="num text-xs text-muted-foreground">{t('recipients', { n: recipients })}</p>
            </CardContent>
          </Card>

          {recipients === 0 ? (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">{t('noRecipients')}</div>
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

      {campaigns.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">{t('history')}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {campaigns.map((c) => (
              <div key={c.id} className="border-b pb-3 text-sm last:border-0">
                <p className="font-medium">{c.header}</p>
                <p className="text-xs text-muted-foreground">{c.body}</p>
                <p className="num mt-1 text-[11px] text-muted-foreground">
                  {formatDateTime(c.created_at, locale, merchant.timezone)} · {t('delivered', { sent: c.sent, total: c.total })}
                  {c.queued > 0 ? ` · ${t('pending', { n: c.queued })}` : ''}
                  {c.failed > 0 ? ` · ${t('failedCount', { n: c.failed })}` : ''}
                  {c.notify ? '' : ` · ${t('noNotify')}`}
                </p>
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
