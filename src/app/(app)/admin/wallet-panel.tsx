import { getTranslations } from 'next-intl/server';
import { walletSummary } from '@/lib/wallet/sync';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { retryWalletNow } from './actions';

export async function WalletPanel() {
  const t = await getTranslations('admin');
  const s = await walletSummary();
  return (
    <Card data-testid="wallet-panel">
      <CardHeader>
        <CardTitle className="text-base">{t('walletTitle')}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-2 text-sm">
        <p>{s.configured ? t('walletOn', { source: s.source ?? '' }) : t('walletOff')}</p>
        {s.configured ? (
          <p dir="ltr" className="num text-xs text-muted-foreground">
            issuer {s.issuerId} · {s.clientEmail}
          </p>
        ) : null}
        <p dir="ltr" className="num text-xs text-muted-foreground">
          APP_BASE_URL = {s.baseUrl} {s.baseIsPublic ? '' : `(${t('walletLocalBase')})`}
        </p>
        <p className="num">
          {t('walletCounts', { queued: s.queued, failed: s.failed, sent: s.sent, passes: s.passes, classes: s.classes })}
        </p>
        {s.lastErrors.length > 0 ? (
          <ul dir="ltr" className="space-y-1 rounded-md bg-red-50 p-2 text-[11px] text-red-900">
            {s.lastErrors.map((e) => (
              <li key={`${e.card_id}-${e.created_at}`}>
                {e.card_id.slice(0, 8)} · x{e.attempts} · {e.last_error}
              </li>
            ))}
          </ul>
        ) : null}
        <form action={retryWalletNow}>
          <Button type="submit" variant="outline" size="sm">
            {t('walletRetry')}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
