import { getTranslations } from 'next-intl/server';
import { Trash2 } from 'lucide-react';
import { requireRole } from '@/lib/auth';
import { formatMoney } from '@/lib/format';
import { listAddonGroups, listMenu, type AddonGroup } from '@/lib/repo';
import { MenuTabs } from '../tabs';
import { deleteAddonGroupAction, saveAddonLinksAction } from './actions';
import { GroupEditor } from './group-editor';
import { ruleSentence } from '@/lib/addon-rule';

export const dynamic = 'force-dynamic';

/**
 * The add-ons library: groups made once (sandwich extras, sauces, drink size)
 * and linked to items or to whole sections, with a pick rule each and add-ons
 * that can be marked as run out.
 */
export default async function AddonsPage({ searchParams }: { searchParams: Promise<{ saved?: string; error?: string; edit?: string; new?: string }> }) {
  const { merchant, staff } = await requireRole(['owner', 'manager']);
  const t = await getTranslations('addons');
  const query = await searchParams;
  const [groups, sections] = await Promise.all([listAddonGroups(merchant.id), listMenu(merchant.id)]);
  const money = (value: number) => formatMoney(value, merchant.currency);
  const itemName = new Map(sections.flatMap((section) => section.items.map((item) => [item.id, item.name_ar] as const)));
  const sectionName = new Map(sections.map((section) => [section.id, section.name_ar] as const));

  const ruleText = (group: AddonGroup) => {
    const rule = ruleSentence(group);
    return t(`rule.${rule.key}`, rule.values);
  };
  const whereText = (group: AddonGroup) => {
    const names = [
      ...group.section_ids.map((id) => t('wholeSection', { name: sectionName.get(id) ?? '' })),
      ...group.item_ids.map((id) => itemName.get(id) ?? ''),
    ].filter(Boolean);
    return names.length ? names.join('، ') : t('notLinked');
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="page-title">{t('title')}</h1>
          <p className="page-subtitle">{t('subtitle')}</p>
        </div>
        {query.saved ? <span className="rounded-md bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700">{t('saved')}</span> : null}
      </div>
      <MenuTabs isOwner={staff.role === 'owner'} />
      {query.error === 'name' ? <p className="error-text">{t('nameRequired')}</p> : null}

      <details className="group/new rounded-xl border bg-card p-4" open={groups.length === 0 || query.new === '1' || (query.error === 'name' && !query.edit)} data-testid="addon-new">
        <summary className="flex cursor-pointer list-none items-center gap-2 text-base font-semibold">
          <span className="grid h-6 w-6 place-items-center rounded-full bg-primary text-primary-foreground">+</span>
          {t('newGroup')}
        </summary>
        <div className="mt-4">
          <GroupEditor currency={merchant.currency} />
        </div>
      </details>

      {groups.length === 0 ? <p className="text-sm text-muted-foreground">{t('empty')}</p> : null}

      {groups.map((group) => (
        <section key={group.id} id={`group-${group.id}`} className="scroll-mt-20 rounded-xl border bg-card p-4" data-testid="addon-group">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold">
                {group.name_ar}
                {group.kind === 'variants' ? <span className="ms-2 rounded bg-primary/10 px-1.5 py-0.5 text-[11px] font-semibold text-primary">{t('kindVariantsTag')}</span> : null}
              </h2>
              <p className="text-xs text-muted-foreground">
                {ruleText(group)} · {t('showsOn')}: <span data-testid="addon-where">{whereText(group)}</span>
              </p>
            </div>
            <form action={deleteAddonGroupAction}>
              <input type="hidden" name="groupId" value={group.id} />
              <button type="submit" aria-label={t('deleteGroup')} title={t('deleteGroup')} className="grid h-8 w-8 place-items-center rounded-lg border text-destructive hover:bg-destructive/10">
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </form>
          </div>

          <ul className="mt-3 flex flex-wrap gap-1.5">
            {group.options.length === 0 ? <li className="text-xs text-muted-foreground">{t('noOptions')}</li> : null}
            {group.options.map((option) => (
              <li
                key={option.id}
                className={`rounded-full border px-2.5 py-1 text-xs ${option.is_available ? '' : 'bg-muted text-muted-foreground line-through'} ${option.is_default ? 'border-primary text-primary' : ''}`}
                data-testid="addon-option"
                data-available={option.is_available ? '1' : '0'}
              >
                {option.name_ar}
                {group.kind === 'variants' ? '' : option.price_delta ? ` +${money(option.price_delta)}` : ` · ${t('free')}`}
                {option.is_default ? ` · ${t('startsTicked')}` : ''}
              </li>
            ))}
          </ul>

          <details className="mt-3 rounded-lg border p-3" open={query.edit === group.id} data-testid="addon-edit">
            <summary className="cursor-pointer text-sm font-semibold">{t('editGroup')}</summary>
            <div className="mt-3">
              <GroupEditor group={group} currency={merchant.currency} onCancelHref={`/menu/addons#group-${group.id}`} />
            </div>
          </details>

          {group.kind === 'variants' ? <p className="mt-2 text-xs text-muted-foreground">{t('variantsWhere')}</p> : null}
          <div className="mt-3 grid gap-3 lg:grid-cols-2">
            {group.kind === 'variants' ? null : (
            <details
              className={`rounded-lg border p-3 ${group.item_ids.length + group.section_ids.length === 0 ? 'border-amber-300 bg-amber-50/60' : ''}`}
              open={group.item_ids.length + group.section_ids.length === 0}
            >
              <summary className="cursor-pointer text-sm font-semibold">{t('whereTitle')}</summary>
              <form action={saveAddonLinksAction} className="mt-2 space-y-2" data-testid="addon-links">
                <input type="hidden" name="groupId" value={group.id} />
                <p className="hint-text">{t('whereHint')}</p>
                <div className="max-h-80 space-y-2 overflow-y-auto">
                  {sections.map((section) => (
                    <div key={section.id} className="rounded-md border p-2">
                      <label className="flex items-center gap-2 text-sm font-semibold">
                        <input type="checkbox" name="section_ids" value={section.id} defaultChecked={group.section_ids.includes(section.id)} className="h-4 w-4 accent-[hsl(var(--primary))]" />
                        {t('wholeSection', { name: section.name_ar })}
                      </label>
                      {section.items.length ? (
                        <div className="mt-1.5 grid gap-1 ps-6 sm:grid-cols-2">
                          {section.items.map((item) => (
                            <label key={item.id} className="flex items-center gap-2 text-xs">
                              <input type="checkbox" name="item_ids" value={item.id} defaultChecked={group.item_ids.includes(item.id)} className="h-3.5 w-3.5 accent-[hsl(var(--primary))]" />
                              {item.name_ar}
                            </label>
                          ))}
                        </div>
                      ) : null}
                    </div>
                  ))}
                </div>
                <div className="flex justify-end">
                  <button type="submit" className="rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground">{t('saveWhere')}</button>
                </div>
              </form>
            </details>
            )}


          </div>
        </section>
      ))}
    </div>
  );
}
