import { getTranslations } from 'next-intl/server';
import { Trash2 } from 'lucide-react';
import { requireRole } from '@/lib/auth';
import { formatMoney } from '@/lib/format';
import { listMenu, listOffers, type OfferRow } from '@/lib/repo';
import { discountFor, offerBadge, offerCovers, offerState, shopClock } from '@/lib/offers';
import { merchantTimeZone } from '@/lib/timezone';
import type { MenuSectionWithItems } from '@/lib/types';
import { MenuTabs } from '../tabs';
import { createOfferAction, deleteOfferAction, toggleOfferAction, updateOfferAction } from './actions';

export const dynamic = 'force-dynamic';

const STATE_STYLE: Record<string, string> = {
  live: 'bg-emerald-50 text-emerald-800',
  later_today: 'bg-sky-50 text-sky-800',
  scheduled: 'bg-sky-50 text-sky-800',
  ended: 'bg-muted text-muted-foreground',
  off: 'bg-muted text-muted-foreground',
};

/** Offers and discounts: on the whole menu, on sections or on items, by dates and hours. */
export default async function OffersPage({ searchParams }: { searchParams: Promise<{ saved?: string; error?: string }> }) {
  const { merchant, staff } = await requireRole(['owner', 'manager']);
  const t = await getTranslations('offers');
  const query = await searchParams;
  const [offers, sections] = await Promise.all([listOffers(merchant.id), listMenu(merchant.id)]);
  const clock = shopClock(merchantTimeZone(merchant));
  const money = (value: number) => formatMoney(value, merchant.currency);
  const items = sections.flatMap((section) => section.items);

  const stateOf = (offer: OfferRow) => (offer.is_active ? offerState(offer, clock) : 'off');
  const coverText = (offer: OfferRow) => {
    if (offer.scope === 'all') return t('coverAll');
    if (offer.scope === 'sections') return sections.filter((section) => offer.section_ids.includes(section.id)).map((section) => section.name_ar).join('، ');
    return items.filter((item) => offer.item_ids.includes(item.id)).map((item) => item.name_ar).join('، ');
  };
  const whenText = (offer: OfferRow) => {
    const parts: string[] = [];
    if (offer.starts_on && offer.ends_on) parts.push(t('fromTo', { from: offer.starts_on, to: offer.ends_on }));
    else if (offer.starts_on) parts.push(t('fromDay', { day: offer.starts_on }));
    else if (offer.ends_on) parts.push(t('untilDay', { day: offer.ends_on }));
    else parts.push(t('noEnd'));
    if (offer.daily_from && offer.daily_to) parts.push(t('hours', { from: offer.daily_from, to: offer.daily_to }));
    return parts.join(' · ');
  };
  // an example the owner can check: the first covered item, its price and after the offer
  const example = (offer: OfferRow) => {
    const item = items.find((entry) => offerCovers(offer, entry));
    if (!item) return null;
    return t('example', { item: item.name_ar, before: money(item.price), after: money(item.price - discountFor(offer, item.price)) });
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
      {query.error ? <p className="error-text" data-testid="offer-error">{t(`errors.${query.error}` as never)}</p> : null}

      <details id="new-offer" className="scroll-mt-20 rounded-xl border bg-card p-4" open={offers.length === 0 || Boolean(query.error)} data-testid="offer-new">
        <summary className="cursor-pointer text-base font-semibold">{t('newOffer')}</summary>
        <OfferForm action={createOfferAction} sections={sections} t={t} currency={merchant.currency} submit={t('create')} />
      </details>

      {offers.length === 0 ? <p className="text-sm text-muted-foreground">{t('empty')}</p> : null}

      {offers.map((offer) => {
        const state = stateOf(offer);
        return (
          <section key={offer.id} id={`offer-${offer.id}`} className="scroll-mt-20 rounded-xl border bg-card p-4" data-testid="offer-card" data-state={state}>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <h2 className="flex flex-wrap items-center gap-2 text-base font-semibold">
                  {offer.name_ar}
                  <span dir="ltr" className="rounded bg-red-600 px-1.5 py-px text-xs font-black text-white">{offerBadge(offer, money)}</span>
                  <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${STATE_STYLE[state]}`}>{t(`state.${state}` as never)}</span>
                </h2>
                <p className="mt-1 text-xs text-muted-foreground">
                  {t('covers')}: {coverText(offer) || '—'} · {whenText(offer)}
                </p>
                {example(offer) ? <p className="mt-1 text-xs">{example(offer)}</p> : null}
              </div>
              <div className="flex items-center gap-2">
                <form action={toggleOfferAction}>
                  <input type="hidden" name="offerId" value={offer.id} />
                  <input type="hidden" name="active" value={offer.is_active ? '0' : '1'} />
                  <button type="submit" className="h-8 rounded-md border px-2.5 text-xs font-semibold hover:bg-muted" data-testid="offer-toggle">
                    {offer.is_active ? t('stop') : t('start')}
                  </button>
                </form>
                <form action={deleteOfferAction}>
                  <input type="hidden" name="offerId" value={offer.id} />
                  <button type="submit" aria-label={t('delete')} title={t('delete')} className="grid h-8 w-8 place-items-center rounded-md border text-destructive hover:bg-destructive/10">
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </form>
              </div>
            </div>
            <details className="mt-3 rounded-lg border p-3">
              <summary className="cursor-pointer text-sm font-semibold">{t('edit')}</summary>
              <OfferForm action={updateOfferAction} sections={sections} t={t} currency={merchant.currency} submit={t('save')} offer={offer} />
            </details>
          </section>
        );
      })}
    </div>
  );
}

function OfferForm({
  action,
  sections,
  t,
  currency,
  submit,
  offer,
}: {
  action: (formData: FormData) => Promise<void>;
  sections: MenuSectionWithItems[];
  t: Awaited<ReturnType<typeof getTranslations<'offers'>>>;
  currency: string;
  submit: string;
  offer?: OfferRow;
}) {
  const scope = offer?.scope ?? 'all';
  return (
    <form action={action} className="mt-3 grid gap-4 lg:grid-cols-2">
      {offer ? <input type="hidden" name="offerId" value={offer.id} /> : null}
      <div className="space-y-3">
        <label className="field">
          <span className="text-sm font-medium">{t('name')}</span>
          <input name="name" required maxLength={60} defaultValue={offer?.name_ar ?? ''} placeholder={t('namePlaceholder')} className="input" />
        </label>
        <div className="grid grid-cols-2 gap-2">
          <label className="field">
            <span className="text-sm font-medium">{t('kind')}</span>
            <select name="kind" defaultValue={offer?.kind ?? 'percent'} className="input">
              <option value="percent">{t('kindPercent')}</option>
              <option value="amount">{t('kindAmount', { currency })}</option>
            </select>
          </label>
          <label className="field">
            <span className="text-sm font-medium">{t('value')}</span>
            <input name="value" required inputMode="decimal" dir="ltr" defaultValue={offer?.value ?? ''} placeholder="20" className="input" />
          </label>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <label className="field">
            <span className="text-sm font-medium">{t('startsOn')}</span>
            <input type="date" name="starts_on" defaultValue={offer?.starts_on ?? ''} className="input" />
          </label>
          <label className="field">
            <span className="text-sm font-medium">{t('endsOn')}</span>
            <input type="date" name="ends_on" defaultValue={offer?.ends_on ?? ''} className="input" />
          </label>
          <label className="field">
            <span className="text-sm font-medium">{t('dailyFrom')}</span>
            <input type="time" name="daily_from" defaultValue={offer?.daily_from ?? ''} className="input" />
          </label>
          <label className="field">
            <span className="text-sm font-medium">{t('dailyTo')}</span>
            <input type="time" name="daily_to" defaultValue={offer?.daily_to ?? ''} className="input" />
          </label>
          <p className="hint-text col-span-2">{t('whenHint')}</p>
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="is_active" defaultChecked={offer ? offer.is_active : true} className="h-4 w-4 accent-[hsl(var(--primary))]" />
          {t('isActive')}
        </label>
      </div>

      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">{t('appliesTo')}</legend>
        {(['all', 'sections', 'items'] as const).map((value) => (
          <label key={value} className="flex items-center gap-2 rounded-lg border px-3 py-2 text-sm has-[:checked]:border-primary has-[:checked]:bg-primary/5">
            <input type="radio" name="scope" value={value} defaultChecked={scope === value} />
            {t(`scope.${value}`)}
          </label>
        ))}
        <div className="max-h-72 space-y-2 overflow-y-auto rounded-lg border p-2">
          <p className="hint-text">{t('targetsHint')}</p>
          {sections.map((section) => (
            <div key={section.id} className="rounded-md border p-2">
              <label className="flex items-center gap-2 text-sm font-semibold">
                <input type="checkbox" name="section_ids" value={section.id} defaultChecked={offer?.section_ids.includes(section.id)} className="h-4 w-4 accent-[hsl(var(--primary))]" />
                {section.name_ar}
              </label>
              {section.items.length ? (
                <div className="mt-1.5 grid gap-1 ps-6 sm:grid-cols-2">
                  {section.items.map((item) => (
                    <label key={item.id} className="flex items-center gap-2 text-xs">
                      <input type="checkbox" name="item_ids" value={item.id} defaultChecked={offer?.item_ids.includes(item.id)} className="h-3.5 w-3.5 accent-[hsl(var(--primary))]" />
                      {item.name_ar}
                    </label>
                  ))}
                </div>
              ) : null}
            </div>
          ))}
        </div>
      </fieldset>

      <div className="flex justify-end lg:col-span-2">
        <button type="submit" className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground">{submit}</button>
      </div>
    </form>
  );
}
