'use client';

import { formatMoney } from '@/lib/format';

import { useMemo, useState, useTransition } from 'react';
import { useTranslations } from 'next-intl';
import { GripVertical, ImagePlus, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { ActionMenu, ActionMenuItem } from '@/components/ui/action-menu';
import { ConfirmSubmit } from '@/components/confirm-submit';
import { menuIcon } from '@/lib/menu-icons';
import type { MenuItem, MenuSectionWithItems } from '@/lib/types';
import { deleteItemAction, reorderItemsAction, toggleItemAction } from '../actions';
import { ItemModal, type AddonGroupChoice } from './item-modal';

type SortKey = 'menu' | 'name' | 'price';

/**
 * The items board: a card per item with its photo, name, price and state, a
 * toolbar for search, section and order, and a dialog for adding or editing.
 * Cards can be dragged inside their own section to change the menu order.
 */
export function ItemsGrid({
  sections,
  currency,
  initialSection,
  locale = 'ar',
  addonGroups = [],
  variantPrices = {},
  openItem,
}: {
  sections: MenuSectionWithItems[];
  currency: string;
  initialSection?: string;
  locale?: string;
  addonGroups?: AddonGroupChoice[];
  variantPrices?: Record<string, Record<string, number>>;
  /** an item to open on arrival (?open=<id>), e.g. a meal from the meals page */
  openItem?: string;
}) {
  const t = useTranslations('menu');
  const tCommon = useTranslations('common');
  const [query, setQuery] = useState('');
  const [sectionFilter, setSectionFilter] = useState(initialSection && sections.some((s) => s.id === initialSection) ? initialSection : 'all');
  const [sort, setSort] = useState<SortKey>('menu');
  const [modal, setModal] = useState<{ item: MenuItem | null; sectionId?: string } | null>(() => {
    const item = openItem ? sections.flatMap((section) => section.items).find((entry) => entry.id === openItem) : null;
    return item ? { item } : null;
  });
  const [orders, setOrders] = useState<Record<string, string[]>>({});
  const [dragging, setDragging] = useState<{ id: string; sectionId: string } | null>(null);
  const [, startTransition] = useTransition();

  const total = sections.reduce((count, section) => count + section.items.length, 0);
  const search = query.trim().toLowerCase();

  const orderOf = (section: MenuSectionWithItems) => orders[section.id] ?? section.items.map((item) => item.id);

  const rows = useMemo(() => {
    const list = sections
      .filter((section) => sectionFilter === 'all' || section.id === sectionFilter)
      .flatMap((section) => {
        const order = orders[section.id] ?? section.items.map((item) => item.id);
        return section.items
          .slice()
          .sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id))
          .map((item) => ({ item, section }));
      })
      .filter(({ item }) => !search || item.name_ar.toLowerCase().includes(search) || (item.name_en ?? '').toLowerCase().includes(search));

    if (sort === 'name') list.sort((a, b) => a.item.name_ar.localeCompare(b.item.name_ar, 'ar'));
    if (sort === 'price') list.sort((a, b) => a.item.price - b.item.price);
    return list;
  }, [sections, sectionFilter, orders, search, sort]);

  const drop = (target: MenuItem, sectionId: string) => {
    if (!dragging || dragging.sectionId !== sectionId || dragging.id === target.id) {
      setDragging(null);
      return;
    }
    const section = sections.find((row) => row.id === sectionId);
    if (!section) return;
    const ids = orderOf(section).filter((id) => id !== dragging.id);
    const at = ids.indexOf(target.id);
    ids.splice(at < 0 ? ids.length : at, 0, dragging.id);
    setOrders((prev) => ({ ...prev, [sectionId]: ids }));
    setDragging(null);
    startTransition(() => {
      void reorderItemsAction(sectionId, ids);
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-0 flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute inset-y-0 start-3 my-auto h-4 w-4 text-muted-foreground" />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t('searchItems')}
            aria-label={t('searchItems')}
            className="w-full rounded-lg border border-border bg-background ps-9 pe-3 py-2 text-sm outline-none focus:border-primary"
          />
        </div>

        <select
          value={sort}
          onChange={(event) => setSort(event.target.value as SortKey)}
          aria-label={t('sortBy')}
          className="rounded-lg border border-border bg-background px-2 py-2 text-xs"
        >
          <option value="menu">{t('sortMenu')}</option>
          <option value="name">{t('sortName')}</option>
          <option value="price">{t('sortPrice')}</option>
        </select>

        <button
          type="button"
          onClick={() => setModal({ item: null, sectionId: sectionFilter === 'all' ? undefined : sectionFilter })}
          className="ms-auto inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary/90"
        >
          <Plus className="h-4 w-4" />
          {t('addItem')}
        </button>
      </div>

      {sections.length > 1 ? (
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSectionFilter('all')}
            className={`rounded-full border px-3 py-1 text-xs ${
              sectionFilter === 'all' ? 'border-primary bg-primary/10 font-medium text-primary' : 'text-muted-foreground hover:bg-accent'
            }`}
          >
            {t('allSections')} · {total}
          </button>
          {sections.map((section) => (
            <button
              key={section.id}
              type="button"
              onClick={() => setSectionFilter(section.id)}
              className={`rounded-full border px-3 py-1 text-xs ${
                sectionFilter === section.id
                  ? 'border-primary bg-primary/10 font-medium text-primary'
                  : 'text-muted-foreground hover:bg-accent'
              }`}
            >
              {section.name_ar} · {section.items.length}
            </button>
          ))}
        </div>
      ) : null}

      {rows.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border bg-card p-8 text-center">
          <p className="text-sm text-muted-foreground">{search ? t('noItemsMatch') : t('noItems')}</p>
          {!search ? (
            <button
              type="button"
              onClick={() => setModal({ item: null })}
              className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-2 text-sm font-semibold text-primary-foreground"
            >
              <Plus className="h-4 w-4" />
              {t('addFirstItem')}
            </button>
          ) : null}
        </div>
      ) : (
        <ul className="overflow-hidden rounded-2xl border border-border bg-card">
          {rows.map(({ item, section }) => (
            <li
              key={item.id}
              draggable
              onDragStart={() => setDragging({ id: item.id, sectionId: section.id })}
              onDragEnd={() => setDragging(null)}
              onDragOver={(event) => event.preventDefault()}
              onDrop={() => drop(item, section.id)}
              className={`flex items-center gap-3 border-b border-border/60 px-3 py-2 last:border-b-0 ${
                dragging?.id === item.id ? 'opacity-50' : ''
              }`}
              data-item={item.name_ar}
            >
              <span className="hidden cursor-grab text-muted-foreground/60 sm:block" title={t('dragToOrder')} aria-hidden>
                <GripVertical className="h-4 w-4" />
              </span>

              <button
                type="button"
                onClick={() => setModal({ item })}
                className="h-12 w-12 shrink-0 overflow-hidden rounded-lg bg-muted"
                aria-label={t('editItem')}
              >
                {item.image_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={item.image_url} alt={item.name_ar} className="h-full w-full object-cover" />
                ) : (
                  <span className="grid h-full w-full place-items-center text-muted-foreground">
                    {item.icon ? (
                      (() => {
                        const ItemIcon = menuIcon(item.icon);
                        return <ItemIcon className="h-4 w-4 text-primary" strokeWidth={1.8} />;
                      })()
                    ) : (
                      <ImagePlus className="h-4 w-4" strokeWidth={1.6} />
                    )}
                  </span>
                )}
              </button>

              <button type="button" onClick={() => setModal({ item })} className="min-w-0 flex-1 text-start">
                <span className="flex items-baseline gap-2">
                  <span className="truncate text-sm font-semibold">{item.name_ar}</span>
                  <span dir="ltr" className="num shrink-0 text-sm font-bold text-primary">
                    {formatMoney(item.price, currency, locale)}
                  </span>
                </span>
                <span className="mt-0.5 flex items-center gap-1.5 text-[11px] text-muted-foreground">
                  <span className="truncate">{section.name_ar}</span>
                  {item.badge ? (
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                        item.badge === 'featured' ? 'bg-amber-500/15 text-amber-700' : 'bg-sky-500/15 text-sky-700'
                      }`}
                    >
                      {item.badge === 'featured' ? t('badgeFeatured') : t('badgeNew')}
                    </span>
                  ) : null}
                  {item.is_available ? null : (
                    <span className="rounded-full bg-destructive/10 px-1.5 py-0.5 text-[10px] font-bold text-destructive">
                      {t('itemPaused')}
                    </span>
                  )}
                </span>
              </button>

              <form action={toggleItemAction} className="shrink-0">
                <input type="hidden" name="id" value={item.id} />
                <input type="hidden" name="available" value={item.is_available ? 'false' : 'true'} />
                <button
                  type="submit"
                  role="switch"
                  aria-checked={item.is_available}
                  title={item.is_available ? t('markSoldOut') : t('markAvailable')}
                  className={`relative h-5 w-9 rounded-full transition-colors ${
                    item.is_available ? 'bg-emerald-500' : 'bg-muted-foreground/30'
                  }`}
                >
                  <span
                    className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all ${
                      item.is_available ? 'start-0.5' : 'start-4'
                    }`}
                  />
                </button>
              </form>

              <ActionMenu label={tCommon('actions')}>
                <ActionMenuItem>
                  <button type="button" onClick={() => setModal({ item })}>
                    <Pencil className="h-3.5 w-3.5" />
                    {t('editItem')}
                  </button>
                </ActionMenuItem>
                <ActionMenuItem className="text-destructive">
                  <form action={deleteItemAction}>
                    <input type="hidden" name="id" value={item.id} />
                    <ConfirmSubmit message={t('deleteItemConfirm')} className="text-destructive">
                      <Trash2 className="h-3.5 w-3.5" />
                      {tCommon('delete')}
                    </ConfirmSubmit>
                  </form>
                </ActionMenuItem>
              </ActionMenu>
            </li>
          ))}
        </ul>
      )}

      {modal ? (
        <ItemModal
          sections={sections.map((section) => ({ id: section.id, name_ar: section.name_ar }))}
          currency={currency}
          item={modal.item}
          defaultSectionId={modal.sectionId}
          addonGroups={addonGroups}
          variantPrices={modal.item ? variantPrices[modal.item.id] ?? {} : {}}
          onClose={() => setModal(null)}
        />
      ) : null}
    </div>
  );
}
