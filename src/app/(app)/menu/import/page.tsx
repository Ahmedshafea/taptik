import Link from 'next/link';
import { getLocale, getTranslations } from 'next-intl/server';
import { ArrowRight } from 'lucide-react';
import { requireRole } from '@/lib/auth';
import { ImportFlow } from './import-flow';

export const dynamic = 'force-dynamic';

export default async function MenuImportPage() {
  const { merchant } = await requireRole(['owner', 'manager']);
  const t = await getTranslations('menuImport');
  const locale = (await getLocale()) === 'en' ? 'en' : 'ar';

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <div className="page-head">
        <div>
          <h1 className="page-title">{t('title')}</h1>
          <p className="page-subtitle">{t('subtitle')}</p>
        </div>
        <Link href="/menu" className="inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium hover:bg-muted">
          <ArrowRight className="h-3.5 w-3.5 ltr:rotate-180" />
          {t('back')}
        </Link>
      </div>
      <ImportFlow money={{ currency: merchant.currency, locale }} />
    </div>
  );
}
