import { getLocale, getTranslations } from 'next-intl/server';
import { requireRole } from '@/lib/auth';
import { formatDateTime, formatNumber } from '@/lib/format';
import { listAlertsByState } from '@/lib/insights';
import { alertText } from '@/lib/alert-text';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { closeAlertAction } from './actions';

export const dynamic = 'force-dynamic';

export default async function AlertsPage() {
  const { merchant } = await requireRole(['owner', 'manager']);
  const t = await getTranslations('alertsPage');
  const tDash = await getTranslations('dashboard');
  const locale = await getLocale();
  const tText = (await getTranslations('alertText')) as unknown as Parameters<typeof alertText>[1];

  const open = await listAlertsByState(merchant.id, true);
  const closed = await listAlertsByState(merchant.id, false, 10);
  const variant = (s: string) => (s === 'critical' ? 'destructive' : s === 'warning' ? 'warning' : 'secondary');

  return (
    <div className="space-y-5">
      <div>
        <h1 className="page-title">{t('title')}</h1>
        <p className="page-subtitle">{t('subtitle')}</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            {t('open', { n: formatNumber(open.length) })}
            <span data-metric="openAlerts" className="hidden">{open.length}</span>
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {open.length === 0 ? <p className="text-sm text-muted-foreground">{t('none')}</p> : null}
          {open.map((alert) => (
            <div key={alert.id} data-alert={alert.id} className="flex items-start gap-3 border-b pb-3 last:border-0 last:pb-0">
              <Badge variant={variant(alert.severity)}>{tDash(`alertTypes.${alert.type}` as never)}</Badge>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium">{alertText(alert, tText).title}</p>
                {alertText(alert, tText).body ? <p className="text-xs text-muted-foreground">{alertText(alert, tText).body}</p> : null}
                <p className="num text-[11px] text-muted-foreground">{formatDateTime(alert.created_at, locale, merchant.timezone)}</p>
              </div>
              <form action={closeAlertAction}>
                <input type="hidden" name="alert_id" value={alert.id} />
                <Button type="submit" size="sm" variant="outline">
                  {t('close')}
                </Button>
              </form>
            </div>
          ))}
        </CardContent>
      </Card>

      {closed.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">{t('closed')}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {closed.map((alert) => (
              <div key={alert.id} className="flex items-center justify-between gap-2 text-sm text-muted-foreground">
                <span className="truncate">{alertText(alert, tText).title}</span>
                <span className="num whitespace-nowrap text-[11px]">
                  {alert.closed_at ? t('closedAt', { when: formatDateTime(alert.closed_at, locale, merchant.timezone) }) : ''}
                </span>
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
