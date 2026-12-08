import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { requireRole } from '@/lib/auth';
import { one } from '@/lib/db';
import { getPaymobConfig } from '@/lib/billing/paymob';
import type { PaymentRow } from '@/lib/billing/service';
import { formatMoney } from '@/lib/format';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { testPayAction } from '../../actions';

export const dynamic = 'force-dynamic';

/** Stand-in for Paymob's hosted page. Exists only in test mode (no live Paymob keys). */
export default async function TestPayPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { merchant, staff } = await requireRole(['owner']);
  const cfg = await getPaymobConfig();
  // the simulated checkout activates a plan, so only the platform admin may use it
  if (cfg.mode !== 'test' || !staff.is_platform_admin) notFound();
  const payment = await one<PaymentRow>("select * from payments where id = ? and merchant_id = ? and status = 'pending'", [id, merchant.id]);
  if (!payment) notFound();
  const t = await getTranslations('billing');

  return (
    <div className="mx-auto max-w-md space-y-4">
      <div data-testid="test-pay-banner" className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm leading-relaxed text-amber-900">
        {t('testPayNote')}
      </div>
      <Card>
        <CardContent className="space-y-3 p-4 text-sm">
          <p className="font-medium">{t('testPayAmount', { amount: formatMoney(payment.amount_cents / 100, payment.currency) })}</p>
          <p dir="ltr" className="text-xs text-muted-foreground">{payment.special_reference}</p>
          <form action={testPayAction} className="space-y-3">
            <input type="hidden" name="payment_id" value={payment.id} />
            <label className="flex items-center gap-2 text-xs">
              <input type="checkbox" name="save_card" />
              {t('testPaySaveCard')}
            </label>
            <div className="flex gap-2">
              <Button type="submit" name="result" value="paid">{t('testPayOk')}</Button>
              <Button type="submit" name="result" value="declined" variant="outline">{t('testPayFail')}</Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
