import { getTranslations } from 'next-intl/server';
import { requirePlatformAdmin } from '@/lib/auth';
import { DEFAULT_PRODUCT, getProduct } from '@/lib/product';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { BrandForm } from './brand-form';

export const dynamic = 'force-dynamic';

export default async function AdminBrandPage() {
  await requirePlatformAdmin('full');
  const t = await getTranslations('admin');
  const product = await getProduct();

  return (
    <div className="space-y-5">
      <div>
        <h1 className="page-title">{t('brand')}</h1>
        <p className="page-subtitle">{t('brandSubtitle')}</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t('brand')}</CardTitle>
        </CardHeader>
        <CardContent>
          <BrandForm product={product} defaults={DEFAULT_PRODUCT} />
        </CardContent>
      </Card>
    </div>
  );
}
