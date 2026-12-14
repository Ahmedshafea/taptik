import Link from 'next/link';
import { getLocale, getTranslations } from 'next-intl/server';
import { requirePlatformAdmin } from '@/lib/auth';
import { listPlans, planLabel } from '@/lib/billing/entitlements';
import { Card, CardContent } from '@/components/ui/card';
import { NewShopForm } from './form';

export const dynamic = 'force-dynamic';

export default async function NewShopPage() {
  await requirePlatformAdmin();
  const t = await getTranslations('admin.sup');
  const locale = await getLocale();
  const plans = (await listPlans()).map((plan) => ({ id: plan.id, label: planLabel(plan, locale) }));

  return (
    <div className="max-w-2xl space-y-5">
      <div>
        <Link href="/admin-console/merchants" className="text-xs text-muted-foreground hover:underline">← {t('backToShops')}</Link>
        <h1 className="page-title">{t('newShopTitle')}</h1>
        <p className="page-subtitle">{t('newShopSubtitle')}</p>
      </div>
      <Card>
        <CardContent className="pt-5">
          <NewShopForm plans={plans} locale={locale} />
        </CardContent>
      </Card>
    </div>
  );
}
