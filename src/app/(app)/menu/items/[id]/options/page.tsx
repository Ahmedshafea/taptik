import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { ArrowRight, Trash2 } from 'lucide-react';
import { requireRole } from '@/lib/auth';
import { formatMoney } from '@/lib/format';
import { getMenuItem, libraryGroupsForItems, listItemOptionGroups } from '@/lib/repo';
import { addGroupAction, addOptionAction, removeGroupAction, removeOptionAction } from './actions';

export const dynamic = 'force-dynamic';

export default async function ItemOptionsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { merchant } = await requireRole(['owner', 'manager']);
  const item = await getMenuItem(merchant.id, id);
  if (!item) notFound();
  const groups = await listItemOptionGroups(merchant.id, id);
  const library = (await libraryGroupsForItems(merchant.id, [{ id: item.id, section_id: item.section_id }])).get(item.id) ?? [];
  const t = await getTranslations('itemOptions');

  return (
    <div className="max-w-[1100px] space-y-5">
      <div>
        <Link href="/menu/items" className="inline-flex items-center gap-1 text-xs text-muted-foreground">
          <ArrowRight className="h-3.5 w-3.5" />
          {t('back')}
        </Link>
        <h1 className="page-title mt-1">{t('title', { name: item.name_ar })}</h1>
        <p className="page-subtitle">{t('subtitle')}</p>
      </div>

      <div className="rounded-xl border border-dashed bg-card p-3 text-sm" data-testid="library-note">
        {library.length ? (
          <p>
            {t('libraryApplies')} <span className="font-semibold">{library.map((group) => group.name_ar).join('، ')}</span>.{' '}
            <Link href="/menu/addons" className="text-primary hover:underline">{t('libraryManage')}</Link>
          </p>
        ) : (
          <p className="text-muted-foreground">
            {t('libraryHint')} <Link href="/menu/addons" className="text-primary hover:underline">{t('libraryManage')}</Link>
          </p>
        )}
      </div>

      {groups.length === 0 ? (
        <p className="rounded-xl border bg-card p-4 text-sm text-muted-foreground">{t('empty')}</p>
      ) : (
        <div className="space-y-3">
          {groups.map((group) => (
            <section key={group.id} className="rounded-xl border bg-card p-4" data-testid="option-group">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-semibold">
                    {group.name_ar}
                    <span className="ms-2 text-xs text-muted-foreground">
                      {group.kind === 'multi' ? t('kindMulti') : t('kindSingle')} · {group.is_required ? t('required') : t('optional')}
                    </span>
                  </p>
                </div>
                <form action={removeGroupAction}>
                  <input type="hidden" name="itemId" value={item.id} />
                  <input type="hidden" name="groupId" value={group.id} />
                  <button type="submit" aria-label={t('removeGroup')} className="grid h-8 w-8 place-items-center rounded-lg border text-destructive">
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </form>
              </div>

              <ul className="mt-2 divide-y">
                {group.options.map((option) => (
                  <li key={option.id} className="flex items-center justify-between gap-2 py-1.5 text-sm">
                    <span>{option.name_ar}</span>
                    <span className="flex items-center gap-3">
                      <span className="num text-xs text-muted-foreground">
                        {option.price_delta ? `+${formatMoney(option.price_delta, merchant.currency)}` : t('free')}
                      </span>
                      <form action={removeOptionAction}>
                        <input type="hidden" name="itemId" value={item.id} />
                        <input type="hidden" name="optionId" value={option.id} />
                        <button type="submit" aria-label={t('removeOption')} className="text-destructive">
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </form>
                    </span>
                  </li>
                ))}
                {group.options.length === 0 ? <li className="py-1.5 text-xs text-muted-foreground">{t('noOptions')}</li> : null}
              </ul>

              <form action={addOptionAction} className="mt-2 flex flex-wrap items-end gap-2">
                <input type="hidden" name="itemId" value={item.id} />
                <input type="hidden" name="groupId" value={group.id} />
                <label className="field flex-1">
                  <span className="text-xs text-muted-foreground">{t('optionName')}</span>
                  <input name="name" required className="input" />
                </label>
                <label className="field w-28">
                  <span className="text-xs text-muted-foreground">{t('price')}</span>
                  <input name="price" type="number" step="0.5" min="0" defaultValue={0} className="input" />
                </label>
                <button type="submit" className="rounded-lg bg-primary px-3 py-2 text-sm font-semibold text-primary-foreground">
                  {t('addOption')}
                </button>
              </form>
            </section>
          ))}
        </div>
      )}

      <form action={addGroupAction} className="rounded-xl border bg-card p-4">
        <p className="text-sm font-semibold">{t('addGroup')}</p>
        <div className="mt-2 flex flex-wrap items-end gap-2">
          <input type="hidden" name="itemId" value={item.id} />
          <label className="field flex-1">
            <span className="text-xs text-muted-foreground">{t('groupName')}</span>
            <input name="name" required placeholder={t('groupPlaceholder')} className="input" />
          </label>
          <label className="field w-40">
            <span className="text-xs text-muted-foreground">{t('kind')}</span>
            <select name="kind" className="input">
              <option value="single">{t('kindSingle')}</option>
              <option value="multi">{t('kindMulti')}</option>
            </select>
          </label>
          <label className="flex items-center gap-2 pb-2 text-sm">
            <input type="checkbox" name="required" className="h-4 w-4" />
            {t('required')}
          </label>
          <button type="submit" className="rounded-lg bg-primary px-3 py-2 text-sm font-semibold text-primary-foreground">
            {t('addGroup')}
          </button>
        </div>
      </form>
    </div>
  );
}
