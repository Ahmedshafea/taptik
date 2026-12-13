import { getLocale, getTranslations } from 'next-intl/server';
import { requireRole } from '@/lib/auth';
import { allVariantPrices, listAddonGroups, listMenu } from '@/lib/repo';
import { MenuTabs } from '../tabs';
import { ItemsGrid } from './items-grid';

export const dynamic = 'force-dynamic';

export default async function MenuItemsPage({
  searchParams,
}: {
  searchParams: Promise<{ section?: string; open?: string }>;
}) {
  const { merchant, staff } = await requireRole(['owner', 'manager']);
  const sp = await searchParams;
  const t = await getTranslations('menu');

  const [sections, groups, variantPrices] = await Promise.all([listMenu(merchant.id), listAddonGroups(merchant.id), allVariantPrices(merchant.id)]);
  const addonGroups = groups.map((group) => ({
    id: group.id,
    kind: group.kind,
    name_ar: group.name_ar,
    options: group.options.map((option) => option.name_ar),
    choices: group.options.map((option) => ({ id: option.id, name_ar: option.name_ar, price: option.price_delta })),
    item_ids: group.item_ids,
    section_ids: group.section_ids,
  }));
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
        <ItemsGrid sections={sections} currency={merchant.currency} initialSection={sp.section} locale={await getLocale()} addonGroups={addonGroups} variantPrices={variantPrices} openItem={sp.open} />
      )}
    </div>
  );
}
