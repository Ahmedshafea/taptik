import { getLocale, getTranslations } from 'next-intl/server';
import { requireRole } from '@/lib/auth';
import { listMenu } from '@/lib/repo';
import { MenuTabs } from '../tabs';
import { ItemsGrid } from './items-grid';

export const dynamic = 'force-dynamic';

export default async function MenuItemsPage({
  searchParams,
}: {
  searchParams: Promise<{ section?: string }>;
}) {
  const { merchant, staff } = await requireRole(['owner', 'manager']);
  const sp = await searchParams;
  const t = await getTranslations('menu');

  const sections = await listMenu(merchant.id);
  const total = sections.reduce((count, section) => count + section.items.length, 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="page-title">{t('itemsTitle')}</h1>
          <p className="page-subtitle">{t('itemsSubtitle')}</p>
        </div>
        <p className="text-xs text-muted-foreground">{t('itemsSummary', { n: total })}</p>
      </div>

      <MenuTabs isOwner={staff.role === 'owner'} />

      {sections.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border bg-card p-6 text-center text-sm text-muted-foreground">
          {t('noSections')}
        </div>
      ) : (
        <ItemsGrid sections={sections} currency={merchant.currency} initialSection={sp.section} locale={await getLocale()} />
      )}
    </div>
  );
}
