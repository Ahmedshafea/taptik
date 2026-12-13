import { getTranslations } from 'next-intl/server';
import { Trash2 } from 'lucide-react';
import { requireRole } from '@/lib/auth';
import { formatMoney } from '@/lib/format';
import { listAddonGroups, listMenu, type AddonGroup } from '@/lib/repo';
import { MenuTabs } from '../tabs';
import {
  addAddonOptionAction,
  createAddonGroupAction,
  deleteAddonGroupAction,
  deleteAddonOptionAction,
  saveAddonLinksAction,
  toggleAddonOptionAction,
  updateAddonGroupAction,
  updateAddonOptionAction,
} from './actions';

export const dynamic = 'force-dynamic';

/**
 * The add-ons library: groups made once (sandwich extras, sauces, drink size)
 * and linked to items or to whole sections, with a pick rule each and add-ons
 * that can be marked as run out.
 */
export default async function AddonsPage({ searchParams }: { searchParams: Promise<{ saved?: string; error?: string }> }) {
  const { merchant, staff } = await requireRole(['owner', 'manager']);
  const t = await getTranslations('addons');
  const query = await searchParams;
  const [groups, sections] = await Promise.all([listAddonGroups(merchant.id), listMenu(merchant.id)]);
  const money = (value: number) => formatMoney(value, merchant.currency);
  const itemName = new Map(sections.flatMap((section) => section.items.map((item) => [item.id, item.name_ar] as const)));
  const sectionName = new Map(sections.map((section) => [section.id, section.name_ar] as const));

  const ruleText = (group: AddonGroup) => {
    if (group.kind === 'variants') return t('variantsRule');
    if (group.max_pick === 1) return group.min_pick > 0 ? t('ruleOneRequired') : t('ruleOneOptional');
    if (group.min_pick === 0) return group.max_pick ? t('ruleUpTo', { n: group.max_pick }) : t('ruleAny');
    if (group.max_pick) return group.min_pick === group.max_pick ? t('ruleExactly', { n: group.max_pick }) : t('ruleBetween', { min: group.min_pick, max: group.max_pick });
    return t('ruleAtLeast', { n: group.min_pick });
  };
  const whereText = (group: AddonGroup) => {
    const names = [
      ...group.section_ids.map((id) => t('wholeSection', { name: sectionName.get(id) ?? '' })),
      ...group.item_ids.map((id) => itemName.get(id) ?? ''),
    ].filter(Boolean);
    return names.length ? names.join('، ') : t('notLinked');
  };

  const ruleFields = (group?: AddonGroup) => {
    const single = group ? group.max_pick === 1 : false;
    return (
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="flex items-center gap-2 rounded-lg border px-3 py-2 text-sm has-[:checked]:border-primary has-[:checked]:bg-primary/5">
          <input type="radio" name="mode" value="single" defaultChecked={single} />
          {t('modeSingle')}
        </label>
        <label className="flex items-center gap-2 rounded-lg border px-3 py-2 text-sm has-[:checked]:border-primary has-[:checked]:bg-primary/5">
          <input type="radio" name="mode" value="multi" defaultChecked={!single} />
          {t('modeMulti')}
        </label>
        <label className="flex items-center gap-2 text-sm sm:col-span-2">
          <input type="checkbox" name="required" defaultChecked={(group?.min_pick ?? 0) > 0} className="h-4 w-4 accent-[hsl(var(--primary))]" />
          {t('required')}
        </label>
        <label className="field">
          <span className="text-xs font-medium">{t('minPick')}</span>
          <input name="min" inputMode="numeric" dir="ltr" defaultValue={group && group.min_pick > 1 ? group.min_pick : ''} placeholder="1" className="input" />
        </label>
        <label className="field">
          <span className="text-xs font-medium">{t('maxPick')}</span>
          <input name="max" inputMode="numeric" dir="ltr" defaultValue={group && group.max_pick && group.max_pick > 1 ? group.max_pick : ''} placeholder={t('noLimit')} className="input" />
        </label>
        <p className="hint-text sm:col-span-2">{t('ruleHint')}</p>
      </div>
    );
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

      <details className="rounded-xl border bg-card p-4" open={groups.length === 0} data-testid="addon-new">
        <summary className="cursor-pointer text-base font-semibold">{t('newGroup')}</summary>
        <form action={createAddonGroupAction} className="mt-3 grid gap-3 lg:grid-cols-2">
          <div className="space-y-3">
            <fieldset className="grid gap-2 sm:grid-cols-2" data-testid="addon-kind">
              <legend className="mb-1 text-sm font-medium">{t('kindTitle')}</legend>
              <label className="flex items-start gap-2 rounded-lg border p-3 text-sm has-[:checked]:border-primary has-[:checked]:bg-primary/5">
                <input type="radio" name="kind" value="addons" defaultChecked className="mt-1" />
                <span>
                  <span className="font-semibold">{t('kindAddons')}</span>
                  <span className="block text-xs text-muted-foreground">{t('kindAddonsHint')}</span>
                </span>
              </label>
              <label className="flex items-start gap-2 rounded-lg border p-3 text-sm has-[:checked]:border-primary has-[:checked]:bg-primary/5">
                <input type="radio" name="kind" value="variants" className="mt-1" />
                <span>
                  <span className="font-semibold">{t('kindVariants')}</span>
                  <span className="block text-xs text-muted-foreground">{t('kindVariantsHint')}</span>
                </span>
              </label>
            </fieldset>
            <label className="field">
              <span className="text-sm font-medium">{t('groupName')}</span>
              <input name="name" required maxLength={40} placeholder={t('groupNamePlaceholder')} className="input" />
            </label>
            {ruleFields()}
          </div>
          <label className="field">
            <span className="text-sm font-medium">{t('firstOptions')}</span>
            <textarea name="options" rows={6} placeholder={t('firstOptionsPlaceholder')} className="input" />
            <span className="hint-text">{t('firstOptionsHint')}</span>
          </label>
          <div className="flex justify-end lg:col-span-2">
            <button type="submit" className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground">{t('create')}</button>
          </div>
        </form>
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

          <ul className="mt-3 divide-y rounded-lg border">
            {group.options.length === 0 ? <li className="p-3 text-xs text-muted-foreground">{t('noOptions')}</li> : null}
            {group.options.map((option) => (
              <li key={option.id} className={`flex flex-wrap items-center gap-2 p-2 ${option.is_available ? '' : 'bg-muted/50'}`} data-testid="addon-option" data-available={option.is_available ? '1' : '0'}>
                <form action={updateAddonOptionAction} className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                  <input type="hidden" name="groupId" value={group.id} />
                  <input type="hidden" name="optionId" value={option.id} />
                  <input name="name" defaultValue={option.name_ar} required maxLength={40} aria-label={t('optionName')} className={`input h-8 min-w-0 flex-1 ${option.is_available ? '' : 'line-through'}`} />
                  {group.kind === 'variants' ? null : (
                    <input name="price" defaultValue={option.price_delta || ''} placeholder="0" inputMode="decimal" dir="ltr" aria-label={t('optionPrice')} className="input h-8 w-24" />
                  )}
                  <button type="submit" className="h-8 rounded-md border px-2 text-xs hover:bg-muted">{t('save')}</button>
                </form>
                <form action={toggleAddonOptionAction}>
                  <input type="hidden" name="groupId" value={group.id} />
                  <input type="hidden" name="optionId" value={option.id} />
                  <input type="hidden" name="available" value={option.is_available ? '0' : '1'} />
                  <button
                    type="submit"
                    className={`h-8 rounded-md px-2 text-xs font-semibold ${option.is_available ? 'border hover:bg-muted' : 'bg-amber-100 text-amber-900'}`}
                    data-testid="addon-toggle"
                  >
                    {option.is_available ? t('markOut') : t('markBack')}
                  </button>
                </form>
                <form action={deleteAddonOptionAction}>
                  <input type="hidden" name="groupId" value={group.id} />
                  <input type="hidden" name="optionId" value={option.id} />
                  <button type="submit" aria-label={t('deleteOption')} className="grid h-8 w-8 place-items-center rounded-md border text-destructive hover:bg-destructive/10">
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </form>
                {!option.is_available ? <span className="w-full text-[11px] text-amber-800">{t('outNote')}</span> : null}
              </li>
            ))}
          </ul>

          <form action={addAddonOptionAction} className="mt-2 flex flex-wrap items-center gap-2">
            <input type="hidden" name="groupId" value={group.id} />
            <input name="name" required maxLength={40} placeholder={t('newOption')} className="input h-9 min-w-0 flex-1" data-testid="addon-new-option" />
            {group.kind === 'variants' ? null : (
              <input name="price" inputMode="decimal" dir="ltr" placeholder={t('pricePlaceholder', { example: money(5) })} className="input h-9 w-32" />
            )}
            <button type="submit" className="h-9 rounded-lg bg-primary px-3 text-xs font-semibold text-primary-foreground">{t('addOption')}</button>
          </form>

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

            <details className="rounded-lg border p-3">
              <summary className="cursor-pointer text-sm font-semibold">{t('editGroup')}</summary>
              <form action={updateAddonGroupAction} className="mt-2 space-y-3">
                <input type="hidden" name="groupId" value={group.id} />
                <label className="field">
                  <span className="text-sm font-medium">{t('groupName')}</span>
                  <input name="name" required maxLength={40} defaultValue={group.name_ar} className="input" />
                </label>
                {group.kind === 'variants' ? null : ruleFields(group)}
                <div className="flex justify-end">
                  <button type="submit" className="rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground">{t('save')}</button>
                </div>
              </form>
            </details>
          </div>
        </section>
      ))}
    </div>
  );
}
