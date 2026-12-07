'use client';

import { formatMoney } from '@/lib/format';
import { startTransition, useActionState, useEffect, useMemo, useRef, useState } from 'react';
import { isValidPhone, phonePlaceholder } from '@/lib/phone';
import { useTranslations } from 'next-intl';
import {
  CakeSlice,
  Clock,
  Coffee,
  CupSoda,
  EggFried,
  Flame,
  Gift,
  MapPin,
  Minus,
  Phone,
  Pizza,
  Plus,
  Search,
  Sparkles,
  Star,
  Salad,
  Sandwich,
  ShoppingBag,
  Trash2,
  ChevronLeft,
  ChevronRight,
  Utensils,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import type { MenuItem, MenuOptionGroup, PublicMenu } from '@/lib/types';
import { placeOrderAction, type OrderState } from './order-actions';

const ICONS: Record<string, typeof Coffee> = {
  coffee: Coffee,
  cold: CupSoda,
  tea: CupSoda,
  food: UtensilsCrossed,
  sandwich: Sandwich,
  dessert: CakeSlice,
  salad: Salad,
  grill: Flame,
  pizza: Pizza,
  breakfast: EggFried,
  other: Utensils,
};

const EMPTY: OrderState = {};

type CartLine = { qty: number; optionIds: string[] };

function lineKey(itemId: string, optionIds: string[]) {
  return optionIds.length ? `${itemId}|${[...optionIds].sort().join(',')}` : itemId;
}

export function MenuOrder({
  menu,
  brand,
  dark,
  onBrandText,
  locale,
  showCalories = true,
  showPrepTime = true,
  ordersEnabled = true,
  deliveryEnabled = false,
  deliveryFee = 0,
  tables = [],
  initialTable = '',
  welcome = '',
  localeSwitcher = null,
  info = { prep: null, hours: null, promo: null },
}: {
  menu: PublicMenu;
  brand: string;
  dark: boolean;
  onBrandText: string;
  locale: string;
  showCalories?: boolean;
  showPrepTime?: boolean;
  ordersEnabled?: boolean;
  deliveryEnabled?: boolean;
  deliveryFee?: number;
  tables?: { id: string; label: string }[];
  initialTable?: string;
  welcome?: string;
  localeSwitcher?: React.ReactNode;
  info?: {
    prep: string | null;
    hours: { open: boolean; time: string } | null;
    promo: { title: string; text: string; sectionId: string | null } | null;
  };
}) {
  const t = useTranslations('publicMenu');
  const tOrders = useTranslations('orders');
  const [state, formAction, pending] = useActionState(placeOrderAction, EMPTY);
  // checked in the browser first so a typo is caught before anything is sent
  const [localError, setLocalError] = useState<string | null>(null);
  const phoneExample = phonePlaceholder(menu.merchant.country);

  const storageKey = `menu-cart-v2:${menu.branch.menu_slug}`;
  const [cart, setCart] = useState<Record<string, CartLine>>({});
  const [open, setOpen] = useState(false);
  // the cart opens on the order review; the details form is the second step
  const [step, setStep] = useState<'cart' | 'checkout'>('cart');
  const [mode, setMode] = useState<'dine_in' | 'pickup' | 'delivery'>('dine_in');
  const modes = deliveryEnabled ? (['dine_in', 'pickup', 'delivery'] as const) : (['dine_in', 'pickup'] as const);
  const loyaltyOffered = Boolean(menu.loyalty_slug);
  const [wantsCard, setWantsCard] = useState(false);
  const [table, setTable] = useState(initialTable);
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  // 'all' lists every item; a category pill shows only that category
  const [category, setCategory] = useState<string>('all');
  const [branchesOpen, setBranchesOpen] = useState(false);
  const sectionName = (section: PublicMenu['sections'][number]) =>
    locale === 'en' && section.name_en ? section.name_en : section.name_ar;
  const [sheet, setSheet] = useState<MenuItem | null>(null);
  const [sheetQty, setSheetQty] = useState(1);
  const [sheetOptions, setSheetOptions] = useState<string[]>([]);
  const [sheetError, setSheetError] = useState(false);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(storageKey);
      if (saved) setCart(JSON.parse(saved) as Record<string, CartLine>);
    } catch {
      // a broken cart must never block the menu
    }
  }, [storageKey]);

  useEffect(() => {
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(cart));
    } catch {
      // ignore private-mode storage errors
    }
  }, [cart, storageKey]);

  const items = useMemo(() => menu.sections.flatMap((section) => section.items), [menu.sections]);
  const byId = useMemo(() => new Map(items.map((item) => [item.id, item])), [items]);
  const optionById = useMemo(() => {
    const map = new Map<string, { group: MenuOptionGroup; option: MenuOptionGroup['options'][number] }>();
    for (const item of items) {
      for (const group of item.option_groups ?? []) {
        for (const option of group.options) map.set(option.id, { group, option });
      }
    }
    return map;
  }, [items]);

  const lines = Object.entries(cart).filter(([, line]) => line.qty > 0);
  const count = lines.reduce((sum, [, line]) => sum + line.qty, 0);
  const linePrice = (key: string, line: CartLine) => {
    const [itemId] = key.split('|');
    const item = byId.get(itemId);
    if (!item) return 0;
    const extras = line.optionIds.reduce((sum, id) => sum + (optionById.get(id)?.option.price_delta ?? 0), 0);
    return (item.price + extras) * line.qty;
  };
  const subtotal = lines.reduce((sum, [key, line]) => sum + linePrice(key, line), 0);
  const fee = mode === 'delivery' ? deliveryFee : 0;
  const total = subtotal + fee;
  // delivery and a loyalty card both need to know who and where
  const contactRequired = mode === 'delivery' || wantsCard;

  const add = (itemId: string, optionIds: string[] = [], qty = 1) =>
    setCart((current) => {
      const key = lineKey(itemId, optionIds);
      const existing = current[key];
      return { ...current, [key]: { qty: (existing?.qty ?? 0) + qty, optionIds } };
    });
  const remove = (key: string) =>
    setCart((current) => {
      const existing = current[key];
      if (!existing) return current;
      const next = { ...current };
      if (existing.qty <= 1) delete next[key];
      else next[key] = { ...existing, qty: existing.qty - 1 };
      return next;
    });

  // Every surface takes the shop's theme colours (set on the page as CSS variables),
  // so cards, the cart and the sheets always match the page around them.
  const skin = {
    card: 'bg-[var(--menu-card)] border border-[var(--menu-border)] text-[var(--menu-fg)]',
    soft: dark ? 'bg-white/5' : 'bg-black/[0.04]',
    muted: 'text-[var(--menu-muted)]',
    chip: 'border-[var(--menu-border)] text-[var(--menu-fg)]',
  };

  const name = (item: MenuItem) => (locale === 'en' && item.name_en ? item.name_en : item.name_ar);
  const description = (item: MenuItem) =>
    locale === 'en' ? item.description_en || item.description_ar : item.description_ar || item.description_en;
  const badgeLabel = (badge: MenuItem['badge']) =>
    badge === 'featured' ? t('featured') : badge === 'new' ? t('new') : null;
  const groupName = (group: MenuOptionGroup) => (locale === 'en' && group.name_en ? group.name_en : group.name_ar);
  const optionName = (option: MenuOptionGroup['options'][number]) =>
    locale === 'en' && option.name_en ? option.name_en : option.name_ar;

  const search = query.trim().toLowerCase();
  const matches = (item: MenuItem) =>
    !search || item.name_ar.toLowerCase().includes(search) || (item.name_en ?? '').toLowerCase().includes(search);
  const visibleSections = menu.sections.filter((section) => section.items.some(matches));
  const activeSectionObj = category === 'all' ? null : menu.sections.find((section) => section.id === category) ?? null;
  const shownItems = (activeSectionObj ? activeSectionObj.items : items).filter(matches);
  const activeTitle = activeSectionObj ? sectionName(activeSectionObj) : t('allCategories');


  const openSheet = (item: MenuItem) => {
    setSheet(item);
    setSheetQty(1);
    setSheetError(false);
    const preselect = (item.option_groups ?? []).flatMap((group) => {
      const defaults = group.options.filter((option) => option.is_default).map((option) => option.id);
      if (defaults.length) return group.kind === 'single' ? defaults.slice(0, 1) : defaults;
      if (group.is_required && group.kind === 'single' && group.options[0]) return [group.options[0].id];
      return [];
    });
    setSheetOptions(preselect);
  };

  const sheetExtras = sheetOptions.reduce((sum, id) => sum + (optionById.get(id)?.option.price_delta ?? 0), 0);
  const sheetTotal = ((sheet?.price ?? 0) + sheetExtras) * sheetQty;

  const confirmSheet = () => {
    if (!sheet) return;
    const missing = (sheet.option_groups ?? []).some(
      (group) => group.is_required && !group.options.some((option) => sheetOptions.includes(option.id))
    );
    if (missing) {
      setSheetError(true);
      return;
    }
    add(sheet.id, sheetOptions, sheetQty);
    setSheet(null);
  };

  const toggleOption = (group: MenuOptionGroup, optionId: string) => {
    setSheetError(false);
    setSheetOptions((current) => {
      if (group.kind === 'single') {
        const withoutGroup = current.filter((id) => !group.options.some((option) => option.id === id));
        return [...withoutGroup, optionId];
      }
      return current.includes(optionId) ? current.filter((id) => id !== optionId) : [...current, optionId];
    });
  };


  const money = (value: number) => formatMoney(value, menu.merchant.currency, locale);
  // the shop's colour, softened, for tiles and selected states
  const brandSoft = `${brand}1f`;
  const brandLine = `${brand}55`;
  const sectionIcon = (section: PublicMenu['sections'][number]) => ICONS[section.icon ?? 'other'] ?? Utensils;
  const iconForItem = (item: MenuItem) => {
    const section = menu.sections.find((entry) => entry.id === item.section_id);
    return section ? sectionIcon(section) : Utensils;
  };
  const openCheckout = () => {
    setStep('checkout');
    setOpen(true);
  };

  const cartLines = (
    <div className="space-y-2.5">
      {lines.map(([key, line]) => {
        const [itemId] = key.split('|');
        const item = byId.get(itemId);
        if (!item) return null;
        const chosen = line.optionIds.map((id) => optionById.get(id)).filter(Boolean);
        return (
          <div key={key} className={`flex items-start justify-between gap-3 rounded-xl p-3 ${skin.soft}`}>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-bold">{name(item)}</p>
              {chosen.length ? (
                <p className={`mt-0.5 text-xs leading-5 ${skin.muted}`}>{chosen.map((entry) => optionName(entry!.option)).join('، ')}</p>
              ) : null}
              <p dir="ltr" className="mt-1 text-end text-sm font-extrabold rtl:text-right" style={{ color: brand }}>
                {money(linePrice(key, line))}
              </p>
            </div>
            <div className={`flex shrink-0 items-center gap-1 rounded-lg border bg-[var(--menu-card)] p-0.5 ${skin.chip}`}>
              <button type="button" aria-label={line.qty > 1 ? t('decrease') : t('removeLine')} onClick={() => remove(key)} className="grid h-7 w-7 place-items-center rounded-md">
                {line.qty > 1 ? <Minus className="h-3.5 w-3.5" /> : <Trash2 className="h-3.5 w-3.5 text-red-500" />}
              </button>
              <span className="num w-5 text-center text-sm font-bold">{line.qty}</span>
              <button type="button" aria-label={t('increase')} onClick={() => add(item.id, line.optionIds)} className="grid h-7 w-7 place-items-center rounded-md">
                <Plus className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        );
      })}
      {count === 0 ? (
        <div className="py-8 text-center">
          <ShoppingBag className={`mx-auto h-8 w-8 ${skin.muted}`} />
          <p className="mt-2 text-sm font-bold">{t('cartEmpty')}</p>
          <p className={`mt-1 text-xs ${skin.muted}`}>{t('cartEmptyHint')}</p>
        </div>
      ) : null}
    </div>
  );

  const cartSummary = (
    <div className="space-y-3">
      <div className="flex items-center justify-between text-base font-extrabold">
        <span>{t('subtotal')}</span>
        <span dir="ltr" style={{ color: brand }}>{money(subtotal)}</span>
      </div>
      <button
        type="button"
        disabled={count === 0}
        onClick={openCheckout}
        className="w-full rounded-xl px-4 py-3 text-sm font-extrabold shadow-md transition disabled:cursor-not-allowed disabled:opacity-40 disabled:shadow-none"
        style={{ backgroundColor: brand, color: onBrandText }}
      >
        {count === 0 ? t('addToStart') : t('continueOrder')}
      </button>
    </div>
  );

  const cartBody = (
    <>
      <div className={`sticky top-0 z-10 flex items-center justify-between gap-2 border-b bg-[var(--menu-card)] px-4 py-3.5 ${skin.chip}`}>
        <div className="flex items-center gap-2">
          {step === 'checkout' ? (
            <button
              type="button"
              aria-label={t('backToCart')}
              onClick={() => setStep('cart')}
              className={`grid h-8 w-8 place-items-center rounded-full border ${skin.chip}`}
            >
              {locale === 'en' ? <ChevronLeft className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
            </button>
          ) : (
            <ShoppingBag className="h-5 w-5" style={{ color: brand }} />
          )}
          <p className="text-base font-extrabold">{step === 'cart' ? t('yourOrder') : t('orderDetails')}</p>
        </div>
        <button type="button" aria-label={t('close')} onClick={() => setOpen(false)} className={`grid h-8 w-8 place-items-center rounded-full ${skin.soft}`}>
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className={step === 'cart' ? '' : 'hidden'}>
        <div className="p-4">{cartLines}</div>
        <div className={`sticky bottom-0 border-t bg-[var(--menu-card)] p-4 ${skin.chip}`}>{cartSummary}</div>
      </div>

            <form
              // Sent by hand instead of action={...}: a form action clears every field after
              // each try, so a guest who mistyped the number had to start over.
              onSubmit={(event) => {
                event.preventDefault();
                const data = new FormData(event.currentTarget);
                const phone = String(data.get('customer_phone') ?? '').trim();
                if ((contactRequired || phone) && !isValidPhone(menu.merchant.country, phone)) {
                  setLocalError('orders.phoneRequired');
                  return;
                }
                setLocalError(null);
                startTransition(() => formAction(data));
              }}
              className={step === 'checkout' ? 'space-y-3 p-4' : 'hidden'}
            >
              <input type="hidden" name="slug" value={menu.branch.menu_slug} />
              <input
                type="hidden"
                name="lines"
                value={JSON.stringify(
                  lines.map(([key, line]) => ({ item_id: key.split('|')[0], qty: line.qty, option_ids: line.optionIds }))
                )}
              />

              <div className="flex gap-2">
                {modes.map((value) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => setMode(value)}
                    className={`flex-1 rounded-lg border px-3 py-2 text-sm font-semibold ${mode === value ? 'border-transparent' : skin.chip}`}
                    style={mode === value ? { backgroundColor: brand, color: onBrandText } : undefined}
                  >
                    {value === 'dine_in' ? t('dineIn') : value === 'pickup' ? t('pickup') : t('delivery')}
                  </button>
                ))}
              </div>
              <input type="hidden" name="mode" value={mode} />

              {mode === 'dine_in' ? (
                initialTable ? (
                  <>
                    <input type="hidden" name="table_label" value={initialTable} />
                    <p className={`rounded-lg border px-3 py-2 text-sm font-semibold ${skin.chip}`}>{t('tableNumber', { n: initialTable })}</p>
                  </>
                ) : tables.length > 0 ? (
                  <label className="block text-xs">
                    <span className={skin.muted}>{t('chooseTable')}</span>
                    <select
                      name="table_label"
                      required
                      value={table}
                      onInvalid={(event) => {
                        const el = event.currentTarget;
                        el.setCustomValidity(t('chooseTableError'));
                      }}
                      onChange={(event) => {
                        event.currentTarget.setCustomValidity('');
                        setTable(event.target.value);
                      }}
                      className={`mt-1 w-full rounded-lg border px-3 py-2 text-sm ${skin.chip} bg-transparent`}
                    >
                      <option value="">{t('chooseTable')}</option>
                      {tables.map((entry) => (
                        <option key={entry.id} value={entry.label}>
                          {t('tableNumber', { n: entry.label })}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : (
                  <label className="block text-xs">
                    <span className={skin.muted}>{t('tableLabel')}</span>
                    <input
                      name="table_label"
                      required
                      value={table}
                      onChange={(event) => setTable(event.target.value)}
                      className={`mt-1 w-full rounded-lg border px-3 py-2 text-sm ${skin.chip} bg-transparent`}
                    />
                  </label>
                )
              ) : null}

              <div className="grid gap-2 sm:grid-cols-2">
                <label className="block text-xs">
                  <span className={skin.muted}>{contactRequired ? t('nameRequired') : t('yourName')}</span>
                  <input name="customer_name" required={contactRequired} minLength={contactRequired ? 2 : undefined} autoComplete="name" className={`mt-1 w-full rounded-lg border px-3 py-2 text-sm ${skin.chip} bg-transparent`} />
                </label>
                <label className="block text-xs">
                  <span className={skin.muted}>{contactRequired ? t('phoneRequired') : t('yourPhone')}</span>
                  <input name="customer_phone" dir="ltr" inputMode="tel" autoComplete="tel" required={contactRequired} placeholder={phoneExample} onChange={() => setLocalError(null)} className={`mt-1 w-full rounded-lg border px-3 py-2 text-sm ${skin.chip} bg-transparent`} />
                </label>
              </div>

              {mode === 'delivery' ? (
                <label className="block text-xs">
                  <span className={skin.muted}>{t('addressLabel')}</span>
                  <textarea
                    name="delivery_address"
                    rows={2}
                    required
                    minLength={5}
                    autoComplete="street-address"
                    placeholder={t('addressPlaceholder')}
                    className={`mt-1 w-full rounded-lg border px-3 py-2 text-sm ${skin.chip} bg-transparent`}
                  />
                </label>
              ) : null}

              {loyaltyOffered ? (
                <label className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-xs ${skin.chip}`}>
                  <input
                    type="checkbox"
                    name="loyalty"
                    checked={wantsCard}
                    onChange={(event) => setWantsCard(event.target.checked)}
                    className="mt-0.5 h-4 w-4"
                    style={{ accentColor: brand }}
                  />
                  <span>
                    <span className="block font-semibold">{t('cardWithOrder')}</span>
                    <span className={skin.muted}>{t('cardWithOrderHint')}</span>
                  </span>
                </label>
              ) : null}

              <label className="block text-xs">
                <span className={skin.muted}>{t('noteLabel')}</span>
                <textarea name="note" rows={2} className={`mt-1 w-full rounded-lg border px-3 py-2 text-sm ${skin.chip} bg-transparent`} />
              </label>

              {localError ?? state.error ? (
                <p className="text-xs text-destructive" role="alert">
                  {(tOrders as unknown as (key: string, values?: Record<string, string>) => string)(
                    ((localError ?? state.error) as string).replace('orders.', ''),
                    { example: phoneExample }
                  )}
                </p>
              ) : null}

              {fee > 0 ? (
                <div className={`flex items-center justify-between text-xs ${skin.muted}`}>
                  <span>{t('deliveryFee')}</span>
                  <span dir="ltr">{formatMoney(fee, menu.merchant.currency, locale)}</span>
                </div>
              ) : null}
              <div className="flex items-center justify-between gap-3">
                <span className="text-sm font-bold">
                  {t('total')}: <span dir="ltr">{formatMoney(total, menu.merchant.currency, locale)}</span>
                </span>
                <button
                  type="submit"
                  disabled={pending}
                  className="rounded-lg px-4 py-2 text-sm font-bold disabled:opacity-60"
                  style={{ backgroundColor: brand, color: onBrandText }}
                >
                  {pending ? t('sending') : t('sendOrder')}
                </button>
              </div>
              <p className={`text-[11px] ${skin.muted}`}>{mode === 'delivery' ? t('payOnDelivery') : t('payAtCounter')}</p>
            </form>

    </>
  );

  const heroGradient = `linear-gradient(135deg, color-mix(in srgb, ${brand} 55%, #000) 0%, ${brand} 55%, color-mix(in srgb, ${brand} 25%, #111) 100%)`;
  const place = [menu.branch.name !== menu.merchant.name ? menu.branch.name : null, menu.branch.city].filter(Boolean).join('، ');

  return (
    <>
      {/* Cover in the restaurant's own colour, with its identity card riding over the edge. */}
      <section className="border-b border-[var(--menu-border)] bg-[var(--menu-card)]">
        <div className="relative h-36 w-full overflow-hidden sm:h-48" style={{ background: heroGradient }}>
          <div
            aria-hidden
            className="absolute inset-0 opacity-20"
            style={{ backgroundImage: 'radial-gradient(#ffffff 1.2px, transparent 1.2px)', backgroundSize: '20px 20px' }}
          />
          <div className="absolute inset-x-0 top-3.5 mx-auto flex w-full max-w-6xl items-center justify-between px-4 sm:px-8">
            {initialTable ? (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-black/45 px-3 py-1 text-xs font-bold text-white backdrop-blur-md">
                <span className="h-2 w-2 rounded-full bg-emerald-400" />
                {ordersEnabled ? t('tableOpen', { n: initialTable }) : t('tableNumber', { n: initialTable })}
              </span>
            ) : (
              <span />
            )}
            <span className="rounded-full bg-white/95 text-slate-800 shadow-sm [&_button]:border-0 [&_button]:bg-transparent [&_button]:text-slate-800">{localeSwitcher}</span>
          </div>
        </div>

        <div className="mx-auto w-full max-w-6xl px-4 pb-5 sm:px-8">
          <div className="relative z-10 -mt-10 flex flex-col gap-3.5 sm:-mt-12">
            <div className="flex items-end gap-3.5">
              <div className="h-20 w-20 shrink-0 rounded-2xl border border-[var(--menu-border)] bg-white p-1.5 shadow-lg sm:h-24 sm:w-24">
                {menu.merchant.logo_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={menu.merchant.logo_url} alt="" className="h-full w-full rounded-xl object-contain" />
                ) : (
                  <span className="grid h-full w-full place-items-center rounded-xl text-3xl font-black sm:text-4xl" style={{ backgroundColor: brand, color: onBrandText }}>
                    {menu.merchant.name.trim().slice(0, 1)}
                  </span>
                )}
              </div>
              <h1 className="min-w-0 flex-1 pb-1 text-xl font-black leading-snug sm:text-3xl">{menu.merchant.name}</h1>
            </div>

            {welcome ? <p className={`text-sm font-semibold leading-7 ${skin.muted}`}>{welcome}</p> : null}

            {menu.rating || info.prep || place || menu.branch.address || info.hours || menu.branch.phone ? (
              <div className="flex flex-wrap items-center gap-2 border-t border-[var(--menu-border)] pt-3">
                {menu.rating ? (
                  <span className="inline-flex items-center gap-1.5 rounded-xl border border-amber-200/80 bg-amber-50 px-3 py-1.5 text-xs font-extrabold text-amber-950">
                    <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                    <span dir="ltr">{menu.rating.average.toFixed(1)}</span>
                    <span className="font-semibold text-amber-700">({t('ratingsCount', { n: menu.rating.count })})</span>
                  </span>
                ) : null}
                {info.prep ? (
                  <span className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200/70 bg-slate-100 px-3 py-1.5 text-xs font-bold text-slate-700">
                    <Clock className="h-3.5 w-3.5" />
                    {t('prepRange', { range: info.prep })}
                  </span>
                ) : null}
                {place || menu.branch.address || info.hours ? (
                  <span className="inline-flex flex-wrap items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-800">
                    <MapPin className="h-3.5 w-3.5" style={{ color: brand }} />
                    {[place || null, menu.branch.address].filter(Boolean).join(' · ')}
                    {info.hours ? (
                      <span className={info.hours.open ? 'text-emerald-700' : 'text-red-600'}>
                        {(place || menu.branch.address) ? '· ' : ''}
                        {info.hours.open ? t('openUntil', { time: info.hours.time }) : t('closedOpensAt', { time: info.hours.time })}
                      </span>
                    ) : null}
                    {menu.other_branches.length > 0 ? (
                      <button type="button" onClick={() => setBranchesOpen(true)} className="ms-1 text-[11px] font-extrabold underline" style={{ color: brand }}>
                        {t('changeBranch')}
                      </button>
                    ) : null}
                  </span>
                ) : null}
                {menu.branch.phone ? (
                  <a
                    href={`tel:${menu.branch.phone}`}
                    dir="ltr"
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-800"
                  >
                    <Phone className="h-3.5 w-3.5" style={{ color: brand }} />
                    {menu.branch.phone}
                  </a>
                ) : null}
              </div>
            ) : null}

            {items.length > 6 ? (
              <div className="relative">
                <Search className={`pointer-events-none absolute start-3.5 top-1/2 h-4 w-4 -translate-y-1/2 ${skin.muted}`} />
                <input
                  type="search"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder={t('searchPlaceholder')}
                  aria-label={t('searchPlaceholder')}
                  className={`w-full rounded-xl border py-2.5 pe-4 ps-10 text-sm outline-none transition focus:bg-[var(--menu-card)] ${skin.chip} ${skin.soft}`}
                  style={{ ['--tw-ring-color' as string]: brand }}
                />
              </div>
            ) : null}
          </div>
        </div>
      </section>

      {/* Category pills, pinned; the one in view is filled with the shop's colour. */}
      <nav aria-label={t('categories')} className="sticky top-0 z-20 border-b border-[var(--menu-border)] bg-[var(--menu-card)] shadow-sm">
        <div className="no-scrollbar mx-auto flex w-full max-w-6xl items-center gap-2 overflow-x-auto px-4 py-3 sm:px-8">
          {[{ id: 'all', label: t('allCategories'), Icon: Sparkles }, ...visibleSections.map((section) => ({ id: section.id, label: sectionName(section), Icon: sectionIcon(section) }))].map(
            ({ id, label, Icon }) => {
              const current = id === category;
              return (
                <button
                  key={id}
                  type="button"
                  aria-pressed={current}
                  onClick={() => {
                    setCategory(id);
                    document.getElementById('menu-items')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  }}
                  className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-4 py-2 text-xs font-extrabold transition ${current ? 'shadow-sm' : 'bg-slate-100 text-slate-700 hover:bg-slate-200/70'}`}
                  style={current ? { backgroundColor: brand, color: onBrandText } : undefined}
                >
                  <Icon className="h-4 w-4" />
                  {label}
                </button>
              );
            }
          )}
        </div>
      </nav>

      <div id="menu-items" className={`mx-auto w-full max-w-6xl scroll-mt-16 px-4 pt-6 sm:px-8 ${ordersEnabled && count > 0 ? 'pb-28' : ''}`}>
        <div className="space-y-5">
          {info.promo ? (
            <div className="flex items-center justify-between gap-3 rounded-2xl border p-4" style={{ backgroundColor: brandSoft, borderColor: brandLine }}>
              <div className="flex items-center gap-3">
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl shadow-sm" style={{ backgroundColor: brand, color: onBrandText }}>
                  <Gift className="h-5 w-5" />
                </span>
                <div>
                  <p className="text-sm font-black">{info.promo.title}</p>
                  {info.promo.text ? <p className={`mt-0.5 text-xs leading-5 ${skin.muted}`}>{info.promo.text}</p> : null}
                </div>
              </div>
              {info.promo.sectionId && menu.sections.some((section) => section.id === info.promo!.sectionId) ? (
                <button
                  type="button"
                  onClick={() => setCategory(info.promo!.sectionId!)}
                  className="shrink-0 rounded-xl bg-white px-3 py-1.5 text-xs font-extrabold shadow-sm transition hover:shadow"
                  style={{ color: brand }}
                >
                  {t('browseSection', { name: sectionName(menu.sections.find((section) => section.id === info.promo!.sectionId)!) })}
                </button>
              ) : null}
            </div>
          ) : null}

          <div className="flex items-center justify-between">
            <h2 className="text-base font-black sm:text-lg">{activeTitle}</h2>
            <span className="rounded-lg bg-slate-200/70 px-2.5 py-1 text-xs font-bold text-slate-600">{t('itemsCount', { n: shownItems.length })}</span>
          </div>
          {shownItems.length > 0 ? (
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                  {shownItems.map((item) => {
                const badge = badgeLabel(item.badge);
                const qty = Object.entries(cart)
                  .filter(([key]) => key === item.id || key.startsWith(`${item.id}|`))
                  .reduce((sum, [, line]) => sum + line.qty, 0);
                const quickAdd = () =>
                  add(item.id, (item.option_groups ?? []).flatMap((group) => group.options.filter((option) => option.is_default).map((option) => option.id)));
                const hasRequired = (item.option_groups ?? []).some((group) => group.is_required);
                return (
                  <article
                    key={item.id}
                    className={`group flex cursor-pointer items-stretch gap-3.5 rounded-2xl border bg-[var(--menu-card)] p-3.5 shadow-sm transition hover:shadow-md ${skin.chip}`}
                    style={{ ['--hover-brand' as string]: brand }}
                    onClick={() => openSheet(item)}
                  >
                    <div className="flex min-w-0 flex-1 flex-col justify-between">
                      <div>
                        {badge || (showCalories && item.calories) || (showPrepTime && item.prep_minutes) ? (
                          <div className="mb-1 flex flex-wrap items-center gap-1.5">
                            {badge ? (
                              <span className="rounded-md px-2 py-0.5 text-[10px] font-extrabold" style={{ backgroundColor: brandSoft, color: brand }}>
                                {badge}
                              </span>
                            ) : null}
                            {showCalories && item.calories ? (
                              <span className={`text-[11px] font-semibold ${skin.muted}`}>{t('calories', { n: item.calories })}</span>
                            ) : null}
                            {showPrepTime && item.prep_minutes ? (
                              <span className={`inline-flex items-center gap-1 text-[11px] font-semibold ${skin.muted}`}>
                                <Clock className="h-3 w-3" />
                                {item.prep_minutes} {t('minutesShort')}
                              </span>
                            ) : null}
                          </div>
                        ) : null}
                        <h3 className="text-sm font-black leading-snug transition group-hover:text-[var(--hover-brand)]">{name(item)}</h3>
                        {description(item) ? (
                          <p className={`mt-1 line-clamp-2 text-xs leading-relaxed ${skin.muted}`}>{description(item)}</p>
                        ) : null}
                      </div>
                      <div className="mt-3 flex items-center justify-between border-t border-[var(--menu-border)] pt-2.5">
                        <span dir="ltr" className="num text-sm font-black" style={{ color: brand }}>
                          {money(item.price)}
                        </span>
                        {ordersEnabled ? (
                          qty > 0 ? (
                            <span
                              className="flex items-center gap-1 rounded-xl p-0.5"
                              style={{ backgroundColor: brandSoft, color: brand }}
                              onClick={(event) => event.stopPropagation()}
                            >
                              <button
                                type="button"
                                aria-label={t('decrease')}
                                onClick={() => {
                                  const key = Object.keys(cart).find((entry) => entry === item.id || entry.startsWith(`${item.id}|`));
                                  if (key) remove(key);
                                }}
                                className="grid h-7 w-7 place-items-center rounded-lg"
                              >
                                <Minus className="h-3.5 w-3.5" />
                              </button>
                              <span className="num min-w-5 text-center text-sm font-black">{qty}</span>
                              <button
                                type="button"
                                aria-label={t('increase')}
                                onClick={() => (hasRequired ? openSheet(item) : quickAdd())}
                                className="grid h-7 w-7 place-items-center rounded-lg"
                              >
                                <Plus className="h-3.5 w-3.5" />
                              </button>
                            </span>
                          ) : (
                            <button
                              type="button"
                              aria-label={t('addToOrder')}
                              onClick={(event) => {
                                event.stopPropagation();
                                openSheet(item);
                              }}
                              className="inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-extrabold transition"
                              style={{ backgroundColor: brandSoft, color: brand }}
                            >
                              <Plus className="h-3.5 w-3.5" />
                              {t('add')}
                            </button>
                          )
                        ) : null}
                      </div>
                    </div>
                    <div className={`grid h-24 w-24 shrink-0 place-items-center self-center overflow-hidden rounded-2xl border border-[var(--menu-border)] sm:h-28 sm:w-28 ${skin.soft}`}>
                      {item.image_url ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={item.image_url} alt="" loading="lazy" className="h-full w-full object-cover" />
                      ) : (
                        (() => {
                          const Icon2 = iconForItem(item);
                          return <Icon2 className="h-9 w-9" style={{ color: brand }} aria-hidden />;
                        })()
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          ) : null}
          {shownItems.length === 0 ? (
            <div className={`rounded-2xl border bg-[var(--menu-card)] py-12 text-center ${skin.chip}`}>
              <Search className={`mx-auto h-8 w-8 ${skin.muted}`} />
              <p className="mt-2 text-sm font-extrabold">{t('searchEmpty')}</p>
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setCategory('all');
                }}
                className="mt-4 rounded-xl px-4 py-2 text-xs font-bold"
                style={{ backgroundColor: brand, color: onBrandText }}
              >
                {t('showAll')}
              </button>
            </div>
          ) : null}
        </div>

      </div>

      {ordersEnabled && count > 0 ? (
        <div className="fixed inset-x-0 bottom-0 z-20 px-3.5 pb-3.5">
          <button
            type="button"
            onClick={() => {
              setStep('cart');
              setOpen(true);
            }}
            className="mx-auto flex w-full max-w-2xl items-center justify-between rounded-2xl p-3.5 shadow-xl transition active:scale-[0.99]"
            style={{ backgroundColor: brand, color: onBrandText }}
          >
            <span className="flex items-center gap-3">
              <span className="num grid h-8 w-8 place-items-center rounded-xl bg-white/20 text-sm font-black">{count}</span>
              <span className="text-start">
                <span className="block text-sm font-extrabold">{t('viewCart')}</span>
                <span className="block text-[11px] opacity-80">{t('viewCartHint')}</span>
              </span>
            </span>
            <span dir="ltr" className="text-base font-black">{money(subtotal)}</span>
          </button>
        </div>
      ) : null}

      {branchesOpen ? (
        <div
          className="fixed inset-0 z-40 flex items-end justify-center bg-black/60 sm:items-center sm:p-4"
          onClick={(event) => {
            if (event.target === event.currentTarget) setBranchesOpen(false);
          }}
        >
          <div className={`menu-sheet w-full max-w-md overflow-hidden rounded-t-3xl shadow-2xl sm:rounded-3xl ${skin.card}`} role="dialog" aria-modal="true" aria-label={t('branchesTitle')}>
            <div className={`flex items-center justify-between border-b px-5 py-4 ${skin.chip}`}>
              <p className="text-base font-black">{t('branchesTitle')}</p>
              <button type="button" aria-label={t('close')} onClick={() => setBranchesOpen(false)} className={`grid h-8 w-8 place-items-center rounded-full ${skin.soft}`}>
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-2.5 p-5">
              <div className="flex items-center justify-between rounded-2xl border p-3.5" style={{ borderColor: brand, backgroundColor: brandSoft }}>
                <span className="text-sm font-black">{place || menu.branch.name}</span>
                <span className="rounded-md px-2 py-0.5 text-[10px] font-extrabold" style={{ backgroundColor: brand, color: onBrandText }}>{t('currentBranch')}</span>
              </div>
              {menu.other_branches.map((entry) => (
                <a
                  key={entry.menu_slug}
                  href={`/m/${encodeURIComponent(entry.menu_slug)}`}
                  className={`flex items-center justify-between rounded-2xl border p-3.5 text-sm font-bold transition hover:bg-slate-50 ${skin.chip}`}
                >
                  <span>{[entry.name, entry.city].filter(Boolean).join('، ')}</span>
                  <MapPin className="h-4 w-4" style={{ color: brand }} />
                </a>
              ))}
            </div>
          </div>
        </div>
      ) : null}

      {sheet ? (
        <div
          className="fixed inset-0 z-40 flex items-end justify-center bg-black/60 backdrop-blur-[2px] sm:items-center sm:p-4"
          onClick={(event) => {
            if (event.target === event.currentTarget) setSheet(null);
          }}
        >
          <div className={`menu-sheet flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl shadow-2xl sm:rounded-3xl ${skin.card}`} role="dialog" aria-modal="true" aria-label={name(sheet)}>
            <div className="relative h-44 shrink-0" style={{ backgroundColor: brandSoft }}>
              {sheet.image_url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={sheet.image_url} alt="" className="h-full w-full object-cover" />
              ) : (
                <span className="grid h-full w-full place-items-center">
                  {(() => {
                    const Icon3 = iconForItem(sheet);
                    return <Icon3 className="h-16 w-16" style={{ color: brand }} aria-hidden />;
                  })()}
                </span>
              )}
              <button
                type="button"
                aria-label={t('close')}
                onClick={() => setSheet(null)}
                className="absolute start-3.5 top-3.5 grid h-9 w-9 place-items-center rounded-full bg-white/95 text-slate-700 shadow"
              >
                <X className="h-4 w-4" />
              </button>
              {showCalories && sheet.calories ? (
                <span className="absolute bottom-3 end-3 rounded-lg bg-black/60 px-2.5 py-1 text-[11px] font-bold text-white">
                  {t('calories', { n: sheet.calories })}
                </span>
              ) : null}
            </div>

            <div className="flex-1 space-y-5 overflow-y-auto p-5">
              <div>
                <div className="flex items-start justify-between gap-3">
                  <h3 className="text-lg font-black leading-snug">{name(sheet)}</h3>
                  <span dir="ltr" className="shrink-0 text-base font-black" style={{ color: brand }}>{money(sheet.price)}</span>
                </div>
                {description(sheet) ? <p className={`mt-1 text-sm leading-7 ${skin.muted}`}>{description(sheet)}</p> : null}
                {showPrepTime && sheet.prep_minutes ? (
                  <p className={`mt-1 flex items-center gap-1 text-xs ${skin.muted}`}>
                    <Clock className="h-3.5 w-3.5" />
                    {t('prep', { n: sheet.prep_minutes })}
                  </p>
                ) : null}
              </div>

              {(sheet.option_groups ?? []).map((group) => (
                <div key={group.id}>
                  <div className="mb-2 flex items-center justify-between">
                    <p className="text-sm font-black">{groupName(group)}</p>
                    <span
                      className={`rounded px-2 py-0.5 text-[11px] font-bold ${group.is_required ? '' : skin.muted}`}
                      style={group.is_required ? { backgroundColor: brandSoft, color: brand } : undefined}
                    >
                      {group.is_required ? t('requiredTag') : t('optionalTag')}
                    </span>
                  </div>
                  {group.kind === 'single' ? (
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                      {group.options.map((option) => {
                        const active = sheetOptions.includes(option.id);
                        return (
                          <button
                            key={option.id}
                            type="button"
                            aria-pressed={active}
                            onClick={() => toggleOption(group, option.id)}
                            className={`rounded-xl border p-2.5 text-center transition ${active ? 'font-black' : `font-bold ${skin.chip}`}`}
                            style={active ? { borderColor: brand, backgroundColor: brandSoft } : undefined}
                          >
                            <span className="block text-sm">{optionName(option)}</span>
                            <span dir="ltr" className="mt-0.5 block text-[11px]" style={{ color: brand }}>
                              {option.price_delta ? `+${money(option.price_delta)}` : t('noExtra')}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {group.options.map((option) => {
                        const active = sheetOptions.includes(option.id);
                        return (
                          <button
                            key={option.id}
                            type="button"
                            role="checkbox"
                            aria-checked={active}
                            onClick={() => toggleOption(group, option.id)}
                            className={`flex w-full items-center justify-between rounded-xl border p-2.5 transition ${active ? '' : skin.chip}`}
                            style={active ? { borderColor: brand, backgroundColor: brandSoft } : undefined}
                          >
                            <span className="flex items-center gap-2.5">
                              <span
                                className={`grid h-5 w-5 place-items-center rounded-md text-xs font-black ${active ? '' : 'border border-[var(--menu-border)]'}`}
                                style={active ? { backgroundColor: brand, color: onBrandText } : undefined}
                              >
                                {active ? '✓' : ''}
                              </span>
                              <span className="text-sm font-bold">{optionName(option)}</span>
                            </span>
                            {option.price_delta ? (
                              <span dir="ltr" className="text-xs font-extrabold" style={{ color: brand }}>+{money(option.price_delta)}</span>
                            ) : null}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              ))}

              {sheetError ? <p className="text-sm font-bold text-red-500" role="alert">{t('requiredMissing')}</p> : null}
            </div>

            {ordersEnabled ? (
              <div className={`flex shrink-0 items-center gap-3 border-t p-4 ${skin.chip}`}>
                <div className={`flex items-center rounded-xl p-1 ${skin.soft}`}>
                  <button type="button" aria-label={t('decrease')} onClick={() => setSheetQty((qty) => Math.max(1, qty - 1))} className="grid h-9 w-9 place-items-center rounded-lg bg-[var(--menu-card)] shadow-sm">
                    <Minus className="h-4 w-4" />
                  </button>
                  <span className="num w-9 text-center text-sm font-black">{sheetQty}</span>
                  <button type="button" aria-label={t('increase')} onClick={() => setSheetQty((qty) => Math.min(20, qty + 1))} className="grid h-9 w-9 place-items-center rounded-lg bg-[var(--menu-card)] shadow-sm">
                    <Plus className="h-4 w-4" />
                  </button>
                </div>
                <button
                  type="button"
                  onClick={confirmSheet}
                  className="flex flex-1 items-center justify-between rounded-xl px-4 py-3 text-sm font-black shadow-md"
                  style={{ backgroundColor: brand, color: onBrandText }}
                >
                  <span>{t('addToCart')}</span>
                  <span dir="ltr">{money(sheetTotal)}</span>
                </button>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}

      {ordersEnabled ? (
        // Kept mounted while closed, so what the guest typed survives closing the cart.
        <div
          className={`fixed inset-0 z-30 items-end justify-center bg-black/60 sm:items-center sm:p-4 ${open ? 'flex' : 'hidden'}`}
          onClick={(event) => {
            if (event.target === event.currentTarget) setOpen(false);
          }}
        >
          <div className={`menu-sheet max-h-[88vh] w-full max-w-lg overflow-y-auto rounded-t-3xl shadow-2xl sm:rounded-3xl ${skin.card}`}>
            {cartBody}
          </div>
        </div>
      ) : null}
    </>
  );
}
