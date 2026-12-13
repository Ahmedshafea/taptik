import { getTranslations } from 'next-intl/server';
import { Trash2 } from 'lucide-react';
import { requireRole } from '@/lib/auth';
import { formatMoney } from '@/lib/format';
import Link from 'next/link';
import { getAppSettings, listMenu, listOffers, listOrderOffers, type OfferRow, type OrderOfferRow } from '@/lib/repo';
import { discountFor, offerBadge, offerCovers, offerState, parseWeekdays, shopClock } from '@/lib/offers';
import type { OfferAudience, OrderOfferType } from '@/lib/order-offers';
import { merchantTimeZone } from '@/lib/timezone';
import type { MenuSectionWithItems } from '@/lib/types';
import { MenuTabs } from '../tabs';
import {
  createOfferAction,
  createOrderOfferAction,
  deleteOfferAction,
  deleteOrderOfferAction,
  toggleOfferAction,
  saveMenuPromoAction,
  toggleOrderOfferAction,
  updateOfferAction,
  updateOrderOfferAction,
} from './actions';

// first_order is an order discount for guests ordering for the first time, ready to fill
const NEW_TYPES = ['items', 'first_order', 'buy_x_get_y', 'bundle_price', 'order_discount', 'free_delivery', 'gift'] as const;
type NewType = (typeof NEW_TYPES)[number];

export const dynamic = 'force-dynamic';

const STATE_STYLE: Record<string, string> = {
  live: 'bg-emerald-50 text-emerald-800',
  later_today: 'bg-sky-50 text-sky-800',
  other_day: 'bg-sky-50 text-sky-800',
  scheduled: 'bg-sky-50 text-sky-800',
  ended: 'bg-muted text-muted-foreground',
  off: 'bg-muted text-muted-foreground',
};

/** Offers and discounts: on the whole menu, on sections or on items, by dates and hours. */
export default async function OffersPage({ searchParams }: { searchParams: Promise<{ saved?: string; error?: string; new?: string }> }) {
  const { merchant, staff } = await requireRole(['owner', 'manager']);
  const t = await getTranslations('offers');
  const tp = await getTranslations('menuSettings');
  const query = await searchParams;
  const [offers, sections, orderOffers, settings] = await Promise.all([
    listOffers(merchant.id),
    listMenu(merchant.id),
    listOrderOffers(merchant.id),
    getAppSettings(merchant.id),
  ]);
  const choosing = NEW_TYPES.includes(query.new as NewType) ? (query.new as NewType) : null;
  const clock = shopClock(merchantTimeZone(merchant));
  const money = (value: number) => formatMoney(value, merchant.currency);
  const items = sections.flatMap((section) => section.items);

  const stateOf = (offer: OfferRow) => (offer.is_active ? offerState(offer, clock) : 'off');
  const coverText = (offer: OfferRow) => {
    if (offer.scope === 'all') return t('coverAll');
    if (offer.scope === 'sections') return sections.filter((section) => offer.section_ids.includes(section.id)).map((section) => section.name_ar).join('، ');
    return items.filter((item) => offer.item_ids.includes(item.id)).map((item) => item.name_ar).join('، ');
  };
  const whenText = (offer: Pick<OfferRow, 'starts_on' | 'ends_on' | 'daily_from' | 'daily_to' | 'weekdays'>) => {
    const parts: string[] = [];
    if (offer.starts_on && offer.ends_on) parts.push(t('fromTo', { from: offer.starts_on, to: offer.ends_on }));
    else if (offer.starts_on) parts.push(t('fromDay', { day: offer.starts_on }));
    else if (offer.ends_on) parts.push(t('untilDay', { day: offer.ends_on }));
    else parts.push(t('noEnd'));
    const days = parseWeekdays(offer.weekdays);
    if (days.length) parts.push(DAY_ORDER.filter((day) => days.includes(day)).map((day) => t(`days.${DAY_KEYS[day]}`)).join('، '));
    if (offer.daily_from && offer.daily_to) parts.push(t('hours', { from: offer.daily_from, to: offer.daily_to }));
    return parts.join(' · ');
  };
  const setText = (offer: OrderOfferRow) => {
    const names = [
      ...sections.filter((section) => offer.target_sections?.includes(section.id)).map((section) => section.name_ar),
      ...items.filter((item) => offer.target_items?.includes(item.id)).map((item) => item.name_ar),
    ];
    return names.length ? names.join('، ') : t('wholeMenu');
  };
  const orderOfferText = (offer: OrderOfferRow) => {
    if (offer.type === 'buy_x_get_y')
      return `${t(offer.same_item ? 'buyGetSame' : 'buyGet', { buy: Number(offer.buy_qty ?? 1), get: Number(offer.get_qty ?? 1) })} · ${setText(offer)}`;
    if (offer.type === 'bundle_price') return `${t('bundleText', { n: Number(offer.bundle_qty ?? 2), price: money(Number(offer.bundle_price ?? 0)) })} · ${setText(offer)}`;
    const over = offer.min_subtotal > 0 ? t('overAmount', { amount: money(offer.min_subtotal) }) : t('anyOrder');
    if (offer.type === 'free_delivery') return `${t('types.free_delivery.title')} · ${over}`;
    if (offer.type === 'gift') return `${t('giftOf', { item: offer.gift_name_ar ?? '—' })} · ${over}`;
    const amount = offer.kind === 'amount' ? money(Number(offer.value ?? 0)) : `${Number(offer.value ?? 0)}%`;
    return `${t('discountOf', { amount })}${offer.max_discount ? ` ${t('upTo', { max: money(offer.max_discount) })}` : ''} · ${over}`;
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

      <section id="new-offer" className="scroll-mt-20 rounded-xl border bg-card p-4" data-testid="offer-new">
        <h2 className="text-base font-semibold">{t('newOffer')}</h2>
        <p className="hint-text mt-0.5">{t('pickType')}</p>
        <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {NEW_TYPES.map((type) => (
            <Link
              key={type}
              href={choosing === type ? '/menu/offers#new-offer' : `/menu/offers?new=${type}#new-offer`}
              scroll={false}
              className={`rounded-xl border p-3 transition hover:border-primary ${choosing === type ? 'border-primary bg-primary/5 ring-1 ring-primary' : ''}`}
              data-testid={`offer-type-${type}`}
            >
              <p className="text-sm font-semibold">{t(`types.${type}.title`)}</p>
              <p className="mt-0.5 text-xs text-muted-foreground">{t(`types.${type}.example`)}</p>
            </Link>
          ))}
        </div>
        {choosing === 'items' ? <OfferForm action={createOfferAction} sections={sections} t={t} currency={merchant.currency} submit={t('create')} /> : null}
        {choosing && choosing !== 'items' ? (
          <OrderOfferForm
            action={createOrderOfferAction}
            type={choosing === 'first_order' ? 'order_discount' : choosing}
            preset={choosing === 'first_order' ? 'first_order' : undefined}
            t={t}
            currency={merchant.currency}
            sections={sections}
            deliveryOn={settings.menu.deliveryEnabled}
            submit={t('create')}
          />
        ) : null}
      </section>

      <MenuPromoBox
        promo={settings.menu}
        sections={sections}
        offers={[
          ...orderOffers.map((offer) => ({ id: offer.id, name: offer.name_ar, state: offer.is_active ? offerState(offer, clock) : 'off' })),
          ...offers.map((offer) => ({ id: offer.id, name: offer.name_ar, state: stateOf(offer) })),
        ]}
        t={tp}
      />

      {offers.length === 0 && orderOffers.length === 0 ? <p className="text-sm text-muted-foreground">{t('empty')}</p> : null}

      {orderOffers.map((offer) => {
        const state = offer.is_active ? offerState(offer, clock) : 'off';
        return (
          <section key={offer.id} id={`order-offer-${offer.id}`} className="scroll-mt-20 rounded-xl border bg-card p-4" data-testid="order-offer-card" data-state={state}>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <h2 className="flex flex-wrap items-center gap-2 text-base font-semibold">
                  {offer.name_ar}
                  <span className="rounded bg-primary/10 px-1.5 py-px text-[11px] font-semibold text-primary">{t(`types.${offer.type}.title`)}</span>
                  <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${STATE_STYLE[state]}`}>{t(`state.${state}` as never)}</span>
                </h2>
                <p className="mt-1 text-xs text-muted-foreground">
                  {orderOfferText(offer)} · {whenText(offer)}
                </p>
                {(offer.audience ?? 'all') !== 'all' ? (
                  <p className="mt-1 text-xs font-medium text-primary" data-testid="order-offer-audience">
                    {t(`audience.${offer.audience}` as never, { days: Number(offer.audience_days ?? 30), amount: money(Number(offer.audience_amount ?? 0)) } as never)}
                  </p>
                ) : null}
                {offer.type === 'free_delivery' && !settings.menu.deliveryEnabled ? <p className="mt-1 text-xs text-amber-700">{t('deliveryOffWarn')}</p> : null}
                {offer.type === 'gift' && offer.gift_price === null ? <p className="mt-1 text-xs text-amber-700">{t('giftGoneWarn')}</p> : null}
              </div>
              <div className="flex items-center gap-2">
                <form action={toggleOrderOfferAction}>
                  <input type="hidden" name="offerId" value={offer.id} />
                  <input type="hidden" name="active" value={offer.is_active ? '0' : '1'} />
                  <button type="submit" className="h-8 rounded-md border px-2.5 text-xs font-semibold hover:bg-muted" data-testid="order-offer-toggle">
                    {offer.is_active ? t('stop') : t('start')}
                  </button>
                </form>
                <form action={deleteOrderOfferAction}>
                  <input type="hidden" name="offerId" value={offer.id} />
                  <button type="submit" aria-label={t('delete')} title={t('delete')} className="grid h-8 w-8 place-items-center rounded-md border text-destructive hover:bg-destructive/10">
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </form>
              </div>
            </div>
            <details className="mt-3 rounded-lg border p-3">
              <summary className="cursor-pointer text-sm font-semibold">{t('edit')}</summary>
              <OrderOfferForm
                action={updateOrderOfferAction}
                type={offer.type}
                t={t}
                currency={merchant.currency}
                sections={sections}
                deliveryOn={settings.menu.deliveryEnabled}
                submit={t('save')}
                offer={offer}
              />
            </details>
          </section>
        );
      })}

      {offers.map((offer) => {
        const state = stateOf(offer);
        return (
          <section key={offer.id} id={`offer-${offer.id}`} className="scroll-mt-20 rounded-xl border bg-card p-4" data-testid="offer-card" data-state={state}>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <h2 className="flex flex-wrap items-center gap-2 text-base font-semibold">
                  {offer.name_ar}
                  <span className="rounded bg-primary/10 px-1.5 py-px text-[11px] font-semibold text-primary">{t('types.items.title')}</span>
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
          <WeekdayPicker selected={offer?.weekdays ?? null} label={t('weekdaysTitle')} hint={t('weekdaysHint')} names={DAY_KEYS.map((key) => t(`days.${key}`))} />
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

/** The form for one kind of order offer: only the fields that kind needs. */
function OrderOfferForm({
  action,
  type,
  t,
  currency,
  sections,
  deliveryOn,
  submit,
  offer,
  preset,
}: {
  preset?: OfferAudience;
  action: (formData: FormData) => Promise<void>;
  type: OrderOfferType;
  t: Awaited<ReturnType<typeof getTranslations<'offers'>>>;
  currency: string;
  sections: MenuSectionWithItems[];
  deliveryOn: boolean;
  submit: string;
  offer?: OrderOfferRow;
}) {
  const modes = offer?.modes ?? ['dine_in', 'pickup', 'delivery'];
  const audience = offer?.audience ?? preset ?? 'all';
  return (
    <form action={action} className="mt-3 grid gap-4 lg:grid-cols-2" data-testid={`order-offer-form-${type}`}>
      <input type="hidden" name="type" value={type} />
      {offer ? <input type="hidden" name="offerId" value={offer.id} /> : null}
      <div className="space-y-3">
        {type === 'free_delivery' && !deliveryOn ? <p className="rounded-lg bg-amber-50 p-2 text-xs text-amber-800">{t('deliveryOffWarn')}</p> : null}
        <label className="field">
          <span className="text-sm font-medium">{t('name')}</span>
          <input name="name" required maxLength={60} defaultValue={offer?.name_ar ?? (preset === 'first_order' ? t('types.first_order.defaultName') : t(`types.${type}.defaultName`))} className="input" />
          <span className="hint-text">{t('nameShown')}</span>
        </label>
        {type === 'buy_x_get_y' ? (
          <div className="space-y-2 rounded-lg border p-3">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span>{t('buyLabel')}</span>
              <input name="buy_qty" required inputMode="numeric" dir="ltr" defaultValue={offer?.buy_qty ?? 2} className="input h-9 w-16 text-center" />
              <span>{t('getLabel')}</span>
              <input name="get_qty" required inputMode="numeric" dir="ltr" defaultValue={offer?.get_qty ?? 1} className="input h-9 w-16 text-center" />
              <span>{t('freeLabel')}</span>
            </div>
            <div className="grid gap-1.5">
              <label className="flex items-start gap-2 rounded-lg border px-2.5 py-2 text-xs has-[:checked]:border-primary has-[:checked]:bg-primary/5">
                <input type="radio" name="match" value="same" defaultChecked={offer ? offer.same_item : true} className="mt-0.5" />
                <span>
                  <span className="block font-semibold">{t('matchSame')}</span>
                  <span className="text-muted-foreground">{t('matchSameHint')}</span>
                </span>
              </label>
              <label className="flex items-start gap-2 rounded-lg border px-2.5 py-2 text-xs has-[:checked]:border-primary has-[:checked]:bg-primary/5">
                <input type="radio" name="match" value="any" defaultChecked={offer ? !offer.same_item : false} className="mt-0.5" />
                <span>
                  <span className="block font-semibold">{t('matchAny')}</span>
                  <span className="text-muted-foreground">{t('matchAnyHint')}</span>
                </span>
              </label>
            </div>
          </div>
        ) : null}
        {type === 'bundle_price' ? (
          <div className="flex flex-wrap items-center gap-2 rounded-lg border p-3 text-sm">
            <span>{t('bundleAny')}</span>
            <input name="bundle_qty" required inputMode="numeric" dir="ltr" defaultValue={offer?.bundle_qty ?? 3} className="input h-9 w-16 text-center" />
            <span>{t('bundleFor')}</span>
            <input name="bundle_price" required inputMode="decimal" dir="ltr" defaultValue={offer?.bundle_price ?? ''} placeholder="40" className="input h-9 w-24 text-center" />
            <span>{currency}</span>
            <p className="hint-text w-full">{t('bundleHint')}</p>
          </div>
        ) : null}
        <label className={`field ${type === 'buy_x_get_y' || type === 'bundle_price' ? 'hidden' : ''}`}>
          <span className="text-sm font-medium">{type === 'free_delivery' ? t('minForFree') : t('minOrder')}</span>
          <input name="min_subtotal" inputMode="decimal" dir="ltr" defaultValue={offer?.min_subtotal || ''} placeholder={type === 'free_delivery' ? '0' : '200'} className="input" />
          <span className="hint-text">{t('minHint', { currency })}</span>
        </label>
        {type === 'order_discount' ? (
          <div className="grid grid-cols-3 gap-2">
            <label className="field">
              <span className="text-sm font-medium">{t('kind')}</span>
              <select name="kind" defaultValue={offer?.kind ?? 'percent'} className="input">
                <option value="percent">{t('kindPercent')}</option>
                <option value="amount">{t('kindAmount', { currency })}</option>
              </select>
            </label>
            <label className="field">
              <span className="text-sm font-medium">{t('value')}</span>
              <input name="value" required inputMode="decimal" dir="ltr" defaultValue={offer?.value ?? ''} placeholder="10" className="input" />
            </label>
            <label className="field">
              <span className="text-sm font-medium">{t('maxDiscount')}</span>
              <input name="max_discount" inputMode="decimal" dir="ltr" defaultValue={offer?.max_discount ?? ''} placeholder={t('noLimit')} className="input" />
            </label>
            <p className="hint-text col-span-3">{t('maxHint')}</p>
          </div>
        ) : null}
        {type === 'gift' ? (
          <label className="field">
            <span className="text-sm font-medium">{t('giftItem')}</span>
            <select name="gift_item_id" required defaultValue={offer?.gift_item_id ?? ''} className="input">
              <option value="" disabled>
                {t('pickGift')}
              </option>
              {sections.map((section) =>
                section.items.length ? (
                  <optgroup key={section.id} label={section.name_ar}>
                    {section.items.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name_ar}
                      </option>
                    ))}
                  </optgroup>
                ) : null
              )}
            </select>
            <span className="hint-text">{t('giftHint')}</span>
          </label>
        ) : null}
        {type !== 'free_delivery' ? (
          <fieldset className="space-y-1">
            <legend className="text-sm font-medium">{t('modesTitle')}</legend>
            <div className="flex flex-wrap gap-2">
              {(['dine_in', 'pickup', 'delivery'] as const).map((mode) => (
                <label key={mode} className="flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs has-[:checked]:border-primary has-[:checked]:bg-primary/5">
                  <input type="checkbox" name="modes" value={mode} defaultChecked={modes.includes(mode)} className="h-3.5 w-3.5 accent-[hsl(var(--primary))]" />
                  {t(`modes.${mode}`)}
                </label>
              ))}
            </div>
          </fieldset>
        ) : null}
        <fieldset className="space-y-1" data-testid="offer-audience">
          <legend className="text-sm font-medium">{t('audienceTitle')}</legend>
          <p className="hint-text">{t('audienceHint')}</p>
          <div className="grid gap-1.5">
            {(['all', 'first_order', 'lapsed', 'spent', 'members'] as const).map((value) => (
              <label key={value} className="flex flex-wrap items-center gap-2 rounded-lg border px-2.5 py-2 text-xs has-[:checked]:border-primary has-[:checked]:bg-primary/5">
                <input type="radio" name="audience" value={value} defaultChecked={audience === value} />
                <span className="font-semibold">{t(`audienceOptions.${value}`)}</span>
                {value === 'lapsed' ? (
                  <span className="flex items-center gap-1">
                    <input name="audience_days" inputMode="numeric" dir="ltr" defaultValue={offer?.audience_days ?? 30} className="input h-7 w-14 text-center text-xs" />
                    {t('audienceDays')}
                  </span>
                ) : null}
                {value === 'spent' ? (
                  <span className="flex items-center gap-1">
                    <input name="audience_amount" inputMode="decimal" dir="ltr" defaultValue={offer?.audience_amount ?? 1000} className="input h-7 w-20 text-center text-xs" />
                    {currency}
                  </span>
                ) : null}
              </label>
            ))}
          </div>
        </fieldset>
      </div>
      <div className="space-y-3">
        {type === 'buy_x_get_y' || type === 'bundle_price' ? (
          <fieldset className="space-y-1">
            <legend className="text-sm font-medium">{t('setTitle')}</legend>
            <p className="hint-text">{t('setHint')}</p>
            <div className="max-h-56 space-y-2 overflow-y-auto rounded-lg border p-2">
              {sections.map((section) => (
                <div key={section.id} className="rounded-md border p-2">
                  <label className="flex items-center gap-2 text-sm font-semibold">
                    <input type="checkbox" name="section_ids" value={section.id} defaultChecked={offer?.target_sections?.includes(section.id)} className="h-4 w-4 accent-[hsl(var(--primary))]" />
                    {t('wholeSectionOf', { name: section.name_ar })}
                  </label>
                  {section.items.length ? (
                    <div className="mt-1.5 grid gap-1 ps-6 sm:grid-cols-2">
                      {section.items.map((item) => (
                        <label key={item.id} className="flex items-center gap-2 text-xs">
                          <input type="checkbox" name="item_ids" value={item.id} defaultChecked={offer?.target_items?.includes(item.id)} className="h-3.5 w-3.5 accent-[hsl(var(--primary))]" />
                          {item.name_ar}
                        </label>
                      ))}
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
          </fieldset>
        ) : null}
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
          <WeekdayPicker selected={offer?.weekdays ?? null} label={t('weekdaysTitle')} hint={t('weekdaysHint')} names={DAY_KEYS.map((key) => t(`days.${key}`))} />
          <p className="hint-text col-span-2">{t('whenHint')}</p>
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="is_active" defaultChecked={offer ? offer.is_active : true} className="h-4 w-4 accent-[hsl(var(--primary))]" />
          {t('isActive')}
        </label>
        <p className="rounded-lg bg-muted/50 p-2 text-xs text-muted-foreground">{t('oneOrderOffer')}</p>
      </div>
      <div className="flex justify-end lg:col-span-2">
        <button type="submit" className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground">{submit}</button>
      </div>
    </form>
  );
}

// Saturday first: the week as shops in Egypt and the Gulf count it (values: 0 Sunday … 6 Saturday)
const DAY_ORDER = [6, 0, 1, 2, 3, 4, 5] as const;
const DAY_KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const;

/** The days an offer repeats on; none ticked means every day. */
function WeekdayPicker({ selected, label, hint, names }: { selected: string | null; label: string; hint: string; names: string[] }) {
  const chosen = parseWeekdays(selected);
  return (
    <fieldset className="col-span-2 space-y-1" data-testid="offer-weekdays">
      <legend className="text-sm font-medium">{label}</legend>
      <div className="flex flex-wrap gap-1.5">
        {DAY_ORDER.map((day) => (
          <label key={day} className="cursor-pointer rounded-full border px-3 py-1 text-xs has-[:checked]:border-primary has-[:checked]:bg-primary has-[:checked]:text-primary-foreground">
            <input type="checkbox" name="weekdays" value={day} defaultChecked={chosen.includes(day)} className="sr-only" />
            {names[day]}
          </label>
        ))}
      </div>
      <p className="hint-text">{hint}</p>
    </fieldset>
  );
}

/** The box at the top of the guest menu announcing an offer; it can follow one offer and show only while it is on. */
function MenuPromoBox({
  promo,
  sections,
  offers,
  t,
}: {
  promo: { promoTitle: string; promoText: string; promoSectionId: string; promoOfferId: string };
  sections: MenuSectionWithItems[];
  offers: { id: string; name: string; state: string }[];
  t: Awaited<ReturnType<typeof getTranslations<'menuSettings'>>>;
}) {
  const followed = offers.find((offer) => offer.id === promo.promoOfferId);
  const status = !promo.promoTitle ? null : !promo.promoOfferId ? 'promoShownAlways' : followed?.state === 'live' ? 'promoShownNow' : 'promoHiddenNow';
  return (
    <section id="menu-promo" className="scroll-mt-20 rounded-xl border bg-card p-4" data-testid="menu-promo">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold">{t('promoTitleLabel')}</h2>
        {status ? (
          <span
            data-testid="menu-promo-status"
            data-status={status}
            className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${status === 'promoHiddenNow' ? 'bg-muted text-muted-foreground' : 'bg-emerald-50 text-emerald-800'}`}
          >
            {t(status)}
          </span>
        ) : null}
      </div>
      <p className="mt-1 text-xs text-muted-foreground">{t('promoBoxHint')}</p>
      <form action={saveMenuPromoAction} className="mt-3 grid gap-3 md:grid-cols-2">
        <label className="field">
          <span className="text-sm font-medium">{t('promoTitle')}</span>
          <input name="promoTitle" maxLength={60} defaultValue={promo.promoTitle} placeholder={t('promoTitlePlaceholder')} className="input" />
        </label>
        <label className="field">
          <span className="text-sm font-medium">{t('promoSection')}</span>
          <select name="promoSectionId" defaultValue={promo.promoSectionId} className="input">
            <option value="">{t('promoNoSection')}</option>
            {sections.map((section) => (
              <option key={section.id} value={section.id}>{section.name_ar}</option>
            ))}
          </select>
        </label>
        <label className="field md:col-span-2">
          <span className="text-sm font-medium">{t('promoText')}</span>
          <input name="promoText" maxLength={160} defaultValue={promo.promoText} placeholder={t('promoTextPlaceholder')} className="input" />
        </label>
        <label className="field md:col-span-2">
          <span className="text-sm font-medium">{t('promoFollow')}</span>
          <select name="promoOfferId" defaultValue={followed ? promo.promoOfferId : ''} className="input" data-testid="menu-promo-offer">
            <option value="">{t('promoAlways')}</option>
            {offers.map((offer) => (
              <option key={offer.id} value={offer.id}>{offer.name}</option>
            ))}
          </select>
          <span className="hint-text">{t('promoFollowHint')}</span>
        </label>
        <div className="flex items-center justify-between gap-3 md:col-span-2">
          <span className="hint-text">{t('promoHint')}</span>
          <button type="submit" className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground">{t('promoSave')}</button>
        </div>
      </form>
    </section>
  );
}
