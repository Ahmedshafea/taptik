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
  Minus,
  Pizza,
  Plus,
  Search,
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
  const [activeSection, setActiveSection] = useState<string>(menu.sections[0]?.id ?? '');
  const tabsRef = useRef<HTMLDivElement>(null);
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

  // Scroll spy: the tab of the section under the pinned bar is marked and kept in view.
  useEffect(() => {
    const nodes = Array.from(document.querySelectorAll<HTMLElement>('[data-section]'));
    if (nodes.length === 0) return;
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter((entry) => entry.isIntersecting).sort((x, y) => x.boundingClientRect.top - y.boundingClientRect.top);
        if (visible[0]) setActiveSection(visible[0].target.getAttribute('data-section') ?? '');
      },
      { rootMargin: '-72px 0px -60% 0px' }
    );
    nodes.forEach((node) => observer.observe(node));
    return () => observer.disconnect();
  }, [query, menu.sections]);

  useEffect(() => {
    const tab = tabsRef.current?.querySelector<HTMLElement>(`[data-tab="${activeSection}"]`);
    tab?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
  }, [activeSection]);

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

  const cartBody = (
    <>

            <div className={`sticky top-0 z-10 flex items-center justify-between gap-2 border-b bg-[var(--menu-card)] px-4 py-3 ${skin.chip}`}>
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
                ) : null}
                <p className="text-base font-bold">{step === 'cart' ? t('yourOrder') : t('orderDetails')}</p>
              </div>
              <button type="button" aria-label={t('close')} onClick={() => setOpen(false)} className={`grid h-8 w-8 place-items-center rounded-full border ${skin.chip}`}>
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className={step === 'cart' ? '' : 'hidden'}>
            <div className="space-y-2 px-4 py-3">
              {lines.map(([key, line]) => {
                const [itemId] = key.split('|');
                const item = byId.get(itemId);
                if (!item) return null;
                const chosen = line.optionIds.map((id) => optionById.get(id)).filter(Boolean);
                return (
                  <div key={key} className="flex items-start justify-between gap-2 text-sm">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">{name(item)}</span>
                      {chosen.length ? (
                        <span className={`block text-[11px] ${skin.muted}`}>
                          {chosen.map((entry) => optionName(entry!.option)).join(' · ')}
                        </span>
                      ) : null}
                    </span>
                    <span className={`flex items-center gap-1 rounded-full border ${skin.chip} p-0.5`}>
                      <button type="button" aria-label={t('decrease')} onClick={() => remove(key)} className="grid h-6 w-6 place-items-center rounded-full">
                        <Minus className="h-3 w-3" />
                      </button>
                      <span className="min-w-4 text-center text-[11px] font-bold">{line.qty}</span>
                      <button type="button" aria-label={t('increase')} onClick={() => add(item.id, line.optionIds)} className="grid h-6 w-6 place-items-center rounded-full">
                        <Plus className="h-3 w-3" />
                      </button>
                    </span>
                    <span dir="ltr" className="font-semibold">{formatMoney(linePrice(key, line), menu.merchant.currency, locale)}</span>
                    <button
                      type="button"
                      aria-label={t('removeLine')}
                      onClick={() => setCart((current) => {
                        const next = { ...current };
                        delete next[key];
                        return next;
                      })}
                      className="text-destructive"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                );
              })}
            </div>
              {count === 0 ? <p className={`px-4 pb-4 text-center text-sm ${skin.muted}`}>{t('cartEmpty')}</p> : null}
              <div className={`sticky bottom-0 space-y-2 border-t bg-[var(--menu-card)] px-4 py-3 ${skin.chip}`}>
                <div className="flex items-center justify-between text-sm font-bold">
                  <span>{t('subtotal')}</span>
                  <span dir="ltr">{formatMoney(subtotal, menu.merchant.currency, locale)}</span>
                </div>
                <button
                  type="button"
                  disabled={count === 0}
                  onClick={() => setStep('checkout')}
                  className="w-full rounded-xl px-4 py-3 text-sm font-bold disabled:opacity-50"
                  style={{ backgroundColor: brand, color: onBrandText }}
                >
                  {t('continueOrder')}
                </button>
              </div>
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
              className={step === 'checkout' ? 'space-y-3 px-4 py-4' : 'hidden'}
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

  return (
    <>
      {/* Pinned category bar: the section in view is underlined in the shop's colour. */}
      <nav
        aria-label={t('categories')}
        className="sticky top-0 z-20 border-b border-[var(--menu-border)] bg-[var(--menu-bg)] shadow-[0_1px_0_var(--menu-border)]"
      >
        <div className="flex items-center gap-2 px-5 sm:px-8">
          <div ref={tabsRef} className="no-scrollbar flex min-w-0 flex-1 gap-6 overflow-x-auto">
            {visibleSections.map((section) => {
              const current = section.id === activeSection;
              return (
                <a
                  key={section.id}
                  href={`#${section.id}`}
                  data-tab={section.id}
                  aria-current={current ? 'true' : undefined}
                  onClick={(event) => {
                    event.preventDefault();
                    setActiveSection(section.id);
                    document.getElementById(section.id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  }}
                  className={`relative shrink-0 whitespace-nowrap py-3.5 text-[15px] transition-colors ${current ? 'font-bold' : `font-semibold ${skin.muted}`}`}
                >
                  {sectionName(section)}
                  <span
                    aria-hidden
                    className="absolute inset-x-0 -bottom-px h-[3px] rounded-full transition-opacity"
                    style={{ backgroundColor: brand, opacity: current ? 1 : 0 }}
                  />
                </a>
              );
            })}
          </div>
          {items.length > 8 ? (
            <button
              type="button"
              aria-label={t('searchPlaceholder')}
              onClick={() => setSearching((value) => !value)}
              className={`grid h-9 w-9 shrink-0 place-items-center rounded-full border ${skin.chip}`}
            >
              {searching ? <X className="h-4 w-4" /> : <Search className="h-4 w-4" />}
            </button>
          ) : null}
        </div>
        {searching ? (
          <div className="px-5 pb-3 sm:px-8">
            <input
              type="search"
              autoFocus
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t('searchPlaceholder')}
              aria-label={t('searchPlaceholder')}
              className={`w-full rounded-xl border bg-[var(--menu-card)] px-4 py-2.5 text-sm outline-none focus:ring-2 ${skin.chip}`}
              style={{ ['--tw-ring-color' as string]: brand }}
            />
          </div>
        ) : null}
      </nav>

      <div className={`px-5 sm:px-8 ${ordersEnabled && count > 0 ? 'pb-28' : ''}`}>
        {menu.sections.map((section) => {
          const sectionItems = section.items.filter(matches);
          if (sectionItems.length === 0) return null;
          return (
            <section key={section.id} id={section.id} data-section={section.id} className="scroll-mt-16 pt-8">
              <h2 className="flex items-baseline gap-2 text-xl font-extrabold sm:text-2xl">
                {sectionName(section)}
                <span className={`text-sm font-semibold ${skin.muted}`}>{sectionItems.length}</span>
              </h2>

              <ul className="mt-2 grid gap-x-10 md:grid-cols-2">
                {sectionItems.map((item) => {
                  const badge = badgeLabel(item.badge);
                  const qty = Object.entries(cart)
                    .filter(([key]) => key === item.id || key.startsWith(`${item.id}|`))
                    .reduce((sum, [, line]) => sum + line.qty, 0);
                  const quickAdd = () =>
                    add(item.id, (item.option_groups ?? []).flatMap((group) => group.options.filter((option) => option.is_default).map((option) => option.id)));
                  const stepper = ordersEnabled ? (
                    qty > 0 ? (
                      <span
                        className="flex items-center gap-1 rounded-full p-1 shadow-md"
                        style={{ backgroundColor: brand, color: onBrandText }}
                      >
                        <button
                          type="button"
                          aria-label={t('decrease')}
                          onClick={() => {
                            const key = Object.keys(cart).find((entry) => entry === item.id || entry.startsWith(`${item.id}|`));
                            if (key) remove(key);
                          }}
                          className="grid h-7 w-7 place-items-center rounded-full"
                        >
                          <Minus className="h-3.5 w-3.5" />
                        </button>
                        <span className="num min-w-4 text-center text-sm font-bold">{qty}</span>
                        <button type="button" aria-label={t('increase')} onClick={quickAdd} className="grid h-7 w-7 place-items-center rounded-full">
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </span>
                    ) : (
                      <button
                        type="button"
                        aria-label={t('addToOrder')}
                        onClick={() => openSheet(item)}
                        className="grid h-9 w-9 place-items-center rounded-full shadow-md"
                        style={{ backgroundColor: brand, color: onBrandText }}
                      >
                        <Plus className="h-[18px] w-[18px]" />
                      </button>
                    )
                  ) : null;
                  return (
                    <li key={item.id} className="flex gap-4 border-b border-[var(--menu-border)] py-5">
                      <button type="button" onClick={() => openSheet(item)} className="min-w-0 flex-1 text-start">
                        <span className="flex flex-wrap items-center gap-2">
                          <span className="text-base font-bold leading-snug">{name(item)}</span>
                          {badge ? (
                            <span
                              className="rounded-md px-2 py-1 text-[11px] font-bold leading-none"
                              style={item.badge === 'featured' ? { backgroundColor: brand, color: onBrandText } : { border: `1px solid ${brand}`, color: brand }}
                            >
                              {badge}
                            </span>
                          ) : null}
                        </span>
                        {description(item) ? (
                          <span className={`mt-1 line-clamp-2 block text-[13px] leading-6 ${skin.muted}`}>{description(item)}</span>
                        ) : null}
                        <span className="mt-2 flex items-center gap-3">
                          <span dir="ltr" className="num text-[15px] font-extrabold">
                            {formatMoney(item.price, menu.merchant.currency, locale)}
                          </span>
                          {showPrepTime && item.prep_minutes ? (
                            <span className={`flex items-center gap-1 text-xs ${skin.muted}`}>
                              <Clock className="h-3.5 w-3.5" />
                              {item.prep_minutes} {t('minutesShort')}
                            </span>
                          ) : null}
                          {showCalories && item.calories ? (
                            <span className={`flex items-center gap-1 text-xs ${skin.muted}`}>
                              <Flame className="h-3.5 w-3.5" />
                              {item.calories}
                            </span>
                          ) : null}
                        </span>
                      </button>
                      {item.image_url ? (
                        <span className="relative shrink-0 self-start">
                          <button type="button" onClick={() => openSheet(item)} aria-label={name(item)}>
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={item.image_url} alt="" loading="lazy" className="h-24 w-24 rounded-2xl object-cover sm:h-28 sm:w-28" />
                          </button>
                          {stepper ? <span className="absolute -bottom-2 end-[-6px]">{stepper}</span> : null}
                        </span>
                      ) : stepper ? (
                        <span className="shrink-0 self-center">{stepper}</span>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}

        {search && menu.sections.every((section) => section.items.filter(matches).length === 0) ? (
          <p className={`py-10 text-center text-sm ${skin.muted}`}>{t('searchEmpty')}</p>
        ) : null}
      </div>

      {ordersEnabled && count > 0 ? (
        <div className="fixed inset-x-0 bottom-0 z-20 px-4 pb-4">
          <button
            type="button"
            onClick={() => {
              setStep('cart');
              setOpen(true);
            }}
            className="mx-auto flex w-full max-w-2xl items-center justify-between rounded-2xl px-4 py-3 shadow-lg"
            style={{ backgroundColor: brand, color: onBrandText }}
          >
            <span className="flex items-center gap-2 text-sm font-bold">
              <ShoppingBag className="h-4 w-4" />
              {t('cartCount', { n: count })}
            </span>
            <span dir="ltr" className="text-sm font-extrabold">{formatMoney(total, menu.merchant.currency, locale)}</span>
          </button>
        </div>
      ) : null}

      {sheet ? (
        <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/60 sm:items-center sm:p-4">
          <div className={`max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-2xl sm:rounded-2xl ${skin.card}`}>
            <div className="relative">
              {sheet.image_url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={sheet.image_url} alt="" className="h-44 w-full object-cover" />
              ) : null}
              <button
                type="button"
                aria-label={t('close')}
                onClick={() => setSheet(null)}
                className={`absolute end-3 top-3 grid h-8 w-8 place-items-center rounded-full ${skin.card}`}
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-3 p-4">
              <div>
                <h3 className="text-base font-extrabold">{name(sheet)}</h3>
                {description(sheet) ? <p className={`mt-1 text-xs ${skin.muted}`}>{description(sheet)}</p> : null}
                <div className={`mt-1.5 flex items-center gap-3 text-[11px] ${skin.muted}`}>
                  {showPrepTime && sheet.prep_minutes ? (
                    <span className="flex items-center gap-1"><Clock className="h-3 w-3" />{t('prep', { n: sheet.prep_minutes })}</span>
                  ) : null}
                  {showCalories && sheet.calories ? (
                    <span className="flex items-center gap-1"><Flame className="h-3 w-3" />{t('calories', { n: sheet.calories })}</span>
                  ) : null}
                </div>
              </div>

              {(sheet.option_groups ?? []).map((group) => (
                <div key={group.id}>
                  <p className="flex items-center gap-2 text-xs font-semibold">
                    {groupName(group)}
                    {group.is_required ? (
                      <span className="rounded-full px-1.5 py-0.5 text-[10px]" style={{ backgroundColor: `${brand}22`, color: brand }}>
                        {t('requiredTag')}
                      </span>
                    ) : null}
                  </p>
                  <div className="mt-1.5 flex flex-wrap gap-2">
                    {group.options.map((option) => {
                      const active = sheetOptions.includes(option.id);
                      return (
                        <button
                          key={option.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() => toggleOption(group, option.id)}
                          className={`rounded-full border px-3 py-1.5 text-xs ${skin.chip}`}
                          style={active ? { backgroundColor: brand, color: onBrandText, borderColor: brand } : undefined}
                        >
                          {optionName(option)}
                          {option.price_delta ? (
                            <span dir="ltr" className="ms-1 font-bold">+{formatMoney(option.price_delta, menu.merchant.currency, locale)}</span>
                          ) : null}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}

              {sheetError ? <p className="text-xs text-destructive">{t('requiredMissing')}</p> : null}

              <div className="flex items-center justify-between gap-3 border-t pt-3">
                <span className={`flex items-center gap-1 rounded-full border ${skin.chip} p-1`}>
                  <button type="button" aria-label={t('decrease')} onClick={() => setSheetQty((qty) => Math.max(1, qty - 1))} className="grid h-7 w-7 place-items-center rounded-full">
                    <Minus className="h-3.5 w-3.5" />
                  </button>
                  <span className="min-w-5 text-center text-sm font-bold">{sheetQty}</span>
                  <button type="button" aria-label={t('increase')} onClick={() => setSheetQty((qty) => Math.min(20, qty + 1))} className="grid h-7 w-7 place-items-center rounded-full">
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </span>
                <button
                  type="button"
                  onClick={confirmSheet}
                  className="flex-1 rounded-xl px-4 py-2.5 text-sm font-bold"
                  style={{ backgroundColor: brand, color: onBrandText }}
                >
                  {t('addFor', { price: formatMoney(sheetTotal, menu.merchant.currency, locale) })}
                </button>
              </div>
            </div>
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
          <div className={`max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-2xl sm:rounded-2xl ${skin.card}`}>
            {cartBody}
          </div>
        </div>
      ) : null}
    </>
  );
}
