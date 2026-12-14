import { getTranslations } from 'next-intl/server';
import { walletSummary } from '@/lib/wallet/sync';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { retryWalletNow, setWalletButtonAction } from './actions';
import { getPlatformSetting } from '@/lib/repo';
import { WALLET_BUTTON_KEY } from '@/lib/wallet/config';

export async function WalletPanel() {
  const t = await getTranslations('admin');
  const s = await walletSummary();
  const buttonOn = (await getPlatformSetting(WALLET_BUTTON_KEY)) === '1';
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
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3" data-testid="wallet-button-switch">
          <div className="min-w-0">
            <p className="font-medium">{t('walletButtonTitle')}</p>
            <p className="text-xs text-muted-foreground">{t(buttonOn ? 'walletButtonOnHint' : 'walletButtonOffHint')}</p>
          </div>
          <form action={setWalletButtonAction}>
            <input type="hidden" name="on" value={buttonOn ? '0' : '1'} />
            <Button type="submit" size="sm" variant={buttonOn ? 'outline' : 'default'} data-state={buttonOn ? 'on' : 'off'}>
              {t(buttonOn ? 'walletButtonHide' : 'walletButtonShow')}
            </Button>
          </form>
        </div>
        <form action={retryWalletNow}>
          <Button type="submit" variant="outline" size="sm">
            {t('walletRetry')}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
