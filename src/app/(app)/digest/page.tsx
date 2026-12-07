import { getLocale, getTranslations } from 'next-intl/server';
import { requireRole } from '@/lib/auth';
import { all } from '@/lib/db';
import { formatDateTime } from '@/lib/format';
import { getPlatformSetting } from '@/lib/repo';
import { hasFeature } from '@/lib/billing/entitlements';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { runDigestNowAction } from './actions';

export const dynamic = 'force-dynamic';

export default async function DigestPage() {
  const { merchant } = await requireRole(['owner', 'manager']);
  const t = await getTranslations('digest');
  const locale = await getLocale();

  const planOk = await hasFeature(merchant.id, 'daily_digest');
  const hasKey = Boolean((await getPlatformSetting('resend_api_key')) || process.env.RESEND_API_KEY);
  const digests = await all<{
    id: string;
    day_key: string;
    recipient: string | null;
    subject: string;
    body_text: string;
    outbox_path: string | null;
    status: 'written' | 'sent' | 'failed';
    error: string | null;
    updated_at: string;
  }>('select * from digests where merchant_id = ? order by day_key desc limit 14', [merchant.id]);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="page-title">{t('title')}</h1>
        <p className="page-subtitle">{t('subtitle')}</p>
      </div>

      <div
        data-testid="digest-mode"
        className={`rounded-lg border p-3 text-sm leading-relaxed ${hasKey ? 'border-emerald-200 bg-emerald-50 text-emerald-900' : 'border-amber-200 bg-amber-50 text-amber-900'}`}
      >
        {hasKey ? t('hasKey') : t('noKey')}
      </div>

      {!planOk ? (
        <div data-testid="digest-plan-off" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-900">{t('planFeature')}</div>
      ) : null}

      <Card>
        <CardContent className="space-y-3 p-4 text-sm">
          <form action={runDigestNowAction}>
            <Button type="submit" size="sm">
              {t('run')}
            </Button>
          </form>
          <p className="text-xs text-muted-foreground">
            {t('command')} <code dir="ltr" className="rounded bg-muted px-1">npm run digest</code>
          </p>
          <p className="text-xs text-muted-foreground">{t('cronNote')}</p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t('history')}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {digests.length === 0 ? <p className="text-sm text-muted-foreground">{t('empty')}</p> : null}
          {digests.map((d) => (
            <div key={d.id} data-digest={d.day_key} className="space-y-2 border-b pb-4 last:border-0">
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span dir="ltr" className="num font-medium">{d.day_key}</span>
                <Badge variant={d.status === 'sent' ? 'success' : d.status === 'failed' ? 'destructive' : 'secondary'}>
                  {t(`status.${d.status}` as never)}
                </Badge>
                <span className="num text-[11px] text-muted-foreground">{formatDateTime(d.updated_at, locale, merchant.timezone)}</span>
              </div>
              {d.recipient ? (
                <p dir="ltr" className="text-[11px] text-muted-foreground">
                  {t('to')}: {d.recipient}
                </p>
              ) : null}
              {d.outbox_path ? (
                <p dir="ltr" className="break-all text-[11px] text-muted-foreground">
                  {t('file')}: {d.outbox_path}
                </p>
              ) : null}
              {d.error ? <p dir="ltr" className="text-[11px] text-red-700">{d.error}</p> : null}
              <pre className="whitespace-pre-wrap rounded-md bg-muted p-3 text-xs leading-relaxed">{d.body_text}</pre>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
