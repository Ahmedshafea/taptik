'use client';

import { offerInLine } from '@/lib/offer-label';
import { CENTRED_COVER, MenuCover, type CoverLook } from '@/components/menu-cover';
import { isMenuIcon, menuIcon } from '@/lib/menu-icons';
import { formatMoney } from '@/lib/format';
import { hasCharges, orderCharges, type ChargeRates } from '@/lib/charges';
import { startTransition, useActionState, useEffect, useMemo, useRef, useState } from 'react';
import { isValidPhone, phonePlaceholder } from '@/lib/phone';
import { DEFAULT_MENU_TEMPLATE, menuTemplateById, ordinalAr, type MenuTemplate } from '@/lib/menu-templates';
import { useTranslations } from 'next-intl';
import {
  CalendarCheck,
  ExternalLink,
  Clock,
  Gift,
  MapPin,
  Minus,
  Plus,
  Search,
  Sparkles,
  Star,
  ShoppingBag,
  Trash2,
  ChevronLeft,
  ChevronRight,
  Utensils,
  X,
  BadgePercent,
  Truck,
  UtensilsCrossed,
} from 'lucide-react';
import type { MenuItem, MenuOptionGroup, PublicMenu } from '@/lib/types';
import { pickRange } from '@/lib/addon-picks';
import { bestOffer, offerBadge, shopClock, type AppliedOffer } from '@/lib/offers';
import { QUANTITY_TYPES, evaluateOrderOffers, inOfferSet, liveOrderOffers, type OrderOffer } from '@/lib/order-offers';
import { placeOrderAction, type OrderState } from './order-actions';
import { rewardDiscount, type RewardGives } from '@/lib/reward-gives';

/** A reward the saved card can use, as /api/my-rewards sends it. */
interface RewardChoiceView {
  ref: string;
  title: string;
  cost: number;
  unit: 'points' | 'stamps';
  gives: Exclude<RewardGives, null>;
  enough: boolean;
}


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
  bookHref = null,
  deliveryEnabled = false,
  deliveryFee = 0,
  offersOnBill = false,
  deliveryMin = 0,
  deliveryArea = '',
  deliveryZones = [],
  socials = [],
  charges = { taxRate: 0, serviceRate: 0, included: false },
  tables = [],
  initialTable = '',
  tableKey = '',
  welcome = '',
  localeSwitcher = null,
  info = { prep: null, hours: null, promo: null },
  template = menuTemplateById(DEFAULT_MENU_TEMPLATE),
  cover = null,
  coverLook = CENTRED_COVER,
}: {
  menu: PublicMenu;
  brand: string;
  dark: boolean;
  onBrandText: string;
  locale: string;
  showCalories?: boolean;
  showPrepTime?: boolean;
  ordersEnabled?: boolean;
  /** The branch's booking page, when the shop takes table bookings. */
  bookHref?: string | null;
  deliveryEnabled?: boolean;
  deliveryFee?: number;
  /** order and quantity offers on table orders count on the whole bill when it is paid */
  offersOnBill?: boolean;
  /** Smallest order before the fee for delivery; 0 = none. */
  deliveryMin?: number;
  /** Where the shop delivers, in the owner's words. */
  deliveryArea?: string;
  /** areas with their own fee; when set, the guest picks one and nowhere else is accepted */
  deliveryZones?: { name: string; fee: number }[];
  /** the shop's own pages, already turned into safe links */
  socials?: { key: 'instagram' | 'facebook' | 'tiktok' | 'whatsapp'; href: string }[];
  /** The shop's VAT and service; the cart shows them before the order is sent. */
  charges?: ChargeRates;
  tables?: { id: string; label: string }[];
  initialTable?: string;
  /** the signed key from the table's QR (table-link.ts): only with it does the order join the table's open order */
  tableKey?: string;
  welcome?: string;
  localeSwitcher?: React.ReactNode;
  info?: {
    prep: string | null;
    hours: { open: boolean; time: string } | null;
    promo: { title: string; text: string; sectionId: string | null } | null;
  };
  template?: MenuTemplate;
  /** Optional header picture chosen by the owner. */
  cover?: string | null;
  /** where the cover is cut, or the whole photo (see MenuCover) */
  coverLook?: CoverLook;
}) {
  const t = useTranslations('publicMenu');
  const tOrders = useTranslations('orders');
  const [state, formAction, pending] = useActionState(placeOrderAction, EMPTY);
  // checked in the browser first so a typo is caught before anything is sent
  const [localError, setLocalError] = useState<string | null>(null);
  // Offers for some guests only (first order, came back, big spenders, members):
  // once the guest types their number, the server says which of them fit.
  const [guestOfferIds, setGuestOfferIds] = useState<string[]>([]);
  const hasTargeted = (menu.order_offers ?? []).some((offer) => (offer.audience ?? 'all') !== 'all');
  const forGuest = (offer: OrderOffer) => (offer.audience ?? 'all') === 'all' || guestOfferIds.includes(offer.id);
  const phoneTimer = useRef<number | null>(null);
  const lookUpGuestOffers = (phone: string) => {
    if (!hasTargeted) return;
    if (phoneTimer.current) window.clearTimeout(phoneTimer.current);
    const digits = phone.replace(/\D/g, '');
    if (digits.length < 8) {
      setGuestOfferIds([]);
      return;
    }
    phoneTimer.current = window.setTimeout(async () => {
      try {
        const response = await fetch('/api/guest-offers', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ slug: menu.branch.menu_slug, phone }),
        });
        const data = (await response.json()) as { ids?: string[] };
        setGuestOfferIds(Array.isArray(data.ids) ? data.ids : []);
      } catch {
        setGuestOfferIds([]);
      }
    }, 500);
  };
  const phoneExample = phonePlaceholder(menu.merchant.country);

  const storageKey = `menu-cart-v2:${menu.branch.menu_slug}`;
  const [cart, setCart] = useState<Record<string, CartLine>>({});
  // the loyalty card saved on this phone, and the rewards it can use here
  const [savedCard, setSavedCard] = useState('');
  const [myRewards, setMyRewards] = useState<{ unit: 'points' | 'stamps'; available: number; name: string; choices: RewardChoiceView[] } | null>(null);
  const [rewardRef, setRewardRef] = useState('');
  useEffect(() => {
    if (!ordersEnabled) return;
    let code = '';
    try {
      code = window.localStorage.getItem(`taptik-card:${menu.merchant.id}`) ?? '';
    } catch {
      return;
    }
    if (!/^[a-f0-9]{16,64}$/.test(code)) return;
    setSavedCard(code);
    fetch('/api/my-rewards', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ slug: menu.branch.menu_slug, code }) })
      .then((response) => (response.ok ? response.json() : { rewards: null }))
      .then((data: { rewards: typeof myRewards }) => setMyRewards(data.rewards))
      .catch(() => undefined);
  }, [ordersEnabled, menu.merchant.id, menu.branch.menu_slug]);
  const [open, setOpen] = useState(false);
  // the cart opens on the order review; the details form is the second step
  const [step, setStep] = useState<'cart' | 'checkout'>('cart');
  const [mode, setMode] = useState<'dine_in' | 'pickup' | 'delivery'>('dine_in');
  const modes = deliveryEnabled ? (['dine_in', 'pickup', 'delivery'] as const) : (['dine_in', 'pickup'] as const);
  const loyaltyOffered = Boolean(menu.loyalty_slug);
  const [wantsCard, setWantsCard] = useState(false);
  const [table, setTable] = useState(initialTable);
  const [query, setQuery] = useState('');
  // 'all' lists every item; a category pill shows only that category
  const [category, setCategory] = useState<string>('all');
  // 'offers' view narrowed to one offer's items, after a tap on its card
  const [offerFilter, setOfferFilter] = useState<string | null>(null);
  const [branchesOpen, setBranchesOpen] = useState(false);
  const sectionName = (section: PublicMenu['sections'][number]) =>
    locale === 'en' && section.name_en ? section.name_en : section.name_ar;
  const [sheet, setSheet] = useState<MenuItem | null>(null);
  const [sheetQty, setSheetQty] = useState(1);
  const [sheetOptions, setSheetOptions] = useState<string[]>([]);
  const [sheetError, setSheetError] = useState(false);

  // The phone's back button closes the cart or an item instead of leaving the menu:
  // an open layer adds one history entry, and going back closes it.
  const layerOpen = open || sheet !== null;
  const pushedLayer = useRef(false);
  useEffect(() => {
    if (layerOpen && !pushedLayer.current) {
      window.history.pushState({ ...(window.history.state ?? {}), menuLayer: true }, '');
      pushedLayer.current = true;
    } else if (!layerOpen && pushedLayer.current) {
      pushedLayer.current = false;
      // closed by its own button: take back the entry it added
      if (window.history.state?.menuLayer) window.history.back();
    }
  }, [layerOpen]);
  useEffect(() => {
    const onBack = () => {
      if (!pushedLayer.current) return;
      pushedLayer.current = false;
      setSheet(null);
      setOpen(false);
    };
    window.addEventListener('popstate', onBack);
    return () => window.removeEventListener('popstate', onBack);
  }, []);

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

  // One random id per browser, so a guest ordering again while their order is still
  // waiting to be started adds to it instead of opening a second one. Nothing about
  // the device is read: the id is made up here and kept in localStorage.
  const [deviceId, setDeviceId] = useState('');
  useEffect(() => {
    try {
      const key = 'menu-device-v1';
      let id = window.localStorage.getItem(key) ?? '';
      if (!/^[A-Za-z0-9_-]{8,64}$/.test(id)) {
        id = (window.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`).replace(
          /[^A-Za-z0-9_-]/g,
          ''
        );
        window.localStorage.setItem(key, id);
      }
      setDeviceId(id);
    } catch {
      // private mode: the order still goes through, it just cannot be matched later
    }
  }, []);

  const items = useMemo(() => menu.sections.flatMap((section) => section.items), [menu.sections]);
  const byId = useMemo(() => new Map(items.map((item) => [item.id, item])), [items]);
  // options by item and id: a size or type choice is shared by many items, each at its own price
  const optionById = useMemo(() => {
    const map = new Map<string, { group: MenuOptionGroup; option: MenuOptionGroup['options'][number] }>();
    for (const item of items) {
      for (const group of item.option_groups ?? []) {
        for (const option of group.options) map.set(`${item.id}|${option.id}`, { group, option });
      }
    }
    return map;
  }, [items]);
  const optionOf = (itemId: string, optionId: string) => optionById.get(`${itemId}|${optionId}`);

  // offers: checked against the shop's own clock, every minute, with the same rule the order is priced by
  const [clock, setClock] = useState(() => shopClock(menu.merchant.timezone));
  useEffect(() => {
    const timer = window.setInterval(() => setClock(shopClock(menu.merchant.timezone)), 60_000);
    return () => window.clearInterval(timer);
  }, [menu.merchant.timezone]);
  const deals = useMemo(() => {
    const map = new Map<string, AppliedOffer>();
    for (const item of items) {
      const applied = bestOffer(item, menu.offers ?? [], clock);
      if (applied) map.set(item.id, applied);
    }
    return map;
  }, [items, menu.offers, clock]);
  const priceOf = (item: MenuItem) => deals.get(item.id)?.price ?? item.price;
  // Sizes and types: the chosen one is the item's price, and the item's offer applies to it.
  const sizeGroup = (item: MenuItem) => (item.option_groups ?? []).find((group) => group.sets_price);
  const dealAt = (item: MenuItem, price: number) => (price === item.price ? deals.get(item.id) ?? null : bestOffer({ ...item, price }, menu.offers ?? [], clock));
  const unitOf = (item: MenuItem, optionIds: string[]) => {
    const size = sizeGroup(item)?.options.find((option) => optionIds.includes(option.id));
    const base = size ? size.price_delta : item.price;
    const unit = dealAt(item, base)?.price ?? base;
    const extras = optionIds.reduce((sum, id) => {
      const entry = optionOf(item.id, id);
      return entry && !entry.group.sets_price ? sum + entry.option.price_delta : sum;
    }, 0);
    return { unit, extras };
  };
  // the lowest size price after the offer, for "from 12" on the item card
  const fromPrice = (item: MenuItem) => {
    const size = sizeGroup(item);
    if (!size) return null;
    const prices = size.options.map((option) => ({ now: dealAt(item, option.price_delta)?.price ?? option.price_delta, was: option.price_delta }));
    return prices.reduce((low, entry) => (entry.now < low.now ? entry : low), prices[0]);
  };
  // items in a live quantity offer ("buy 2 get 1"), for a tag on their cards
  const quantityDeals = useMemo(() => {
    const map = new Map<string, OrderOffer>();
    const live = (menu.order_offers ?? []).filter(
      (offer) => (offer.audience ?? 'all') === 'all' && QUANTITY_TYPES.includes(offer.type) && offer.modes.some((way) => liveOrderOffers([offer], way, clock).length > 0)
    );
    for (const item of items) {
      const offer = live.find((entry) => inOfferSet(entry, { item_id: item.id, section_id: item.section_id, kind: item.kind }));
      if (offer) map.set(item.id, offer);
    }
    return map;
  }, [items, menu.order_offers, clock]);

  // A saved cart can hold an item the shop has since marked sold out (it is no
  // longer on the menu) or an option it removed: take those out and say so.
  const [cartTrimmed, setCartTrimmed] = useState(false);
  useEffect(() => {
    const stale = Object.entries(cart).filter(
      ([key, line]) => !byId.has(key.split('|')[0]) || line.optionIds.some((id) => !optionById.has(`${key.split('|')[0]}|${id}`))
    );
    if (stale.length === 0) return;
    setCart((current) => {
      const next = { ...current };
      for (const [key] of stale) delete next[key];
      return next;
    });
    setCartTrimmed(true);
  }, [cart, byId, optionById]);

  const lines = Object.entries(cart).filter(([key, line]) => line.qty > 0 && byId.has(key.split('|')[0]));
  const count = lines.reduce((sum, [, line]) => sum + line.qty, 0);
  const linePrice = (key: string, line: CartLine) => {
    const [itemId] = key.split('|');
    const item = byId.get(itemId);
    if (!item) return 0;
    const { unit, extras } = unitOf(item, line.optionIds);
    return (unit + extras) * line.qty;
  };
  const subtotal = lines.reduce((sum, [key, line]) => sum + linePrice(key, line), 0);
  const [zoneName, setZoneName] = useState('');
  const zone = deliveryZones.find((entry) => entry.name === zoneName) ?? null;
  // with areas, the fee is the chosen area's (nothing until one is chosen)
  const baseFee = mode === 'delivery' ? (deliveryZones.length ? zone?.fee ?? 0 : deliveryFee) : 0;
  // the order offer the server will apply, and the next one the guest is close to
  // each cart unit as quantity offers count it: its own price after item offers, without add-ons
  const offerLines = lines.flatMap(([key, line]) => {
    const item = byId.get(key.split('|')[0]);
    return item ? [{ item_id: item.id, section_id: item.section_id, kind: item.kind, unit: unitOf(item, line.optionIds).unit, qty: line.qty }] : [];
  });
  // a shop that counts offers on the table bill: a table order gets them when the bill is paid
  const offersWaitForBill = offersOnBill && mode === 'dine_in';
  const orderOffer = evaluateOrderOffers(offersWaitForBill ? [] : (menu.order_offers ?? []).filter(forGuest), { subtotal, mode, deliveryFee: baseFee, lines: offerLines }, clock);
  const orderDiscount = orderOffer.applied?.discount ?? 0;
  const fee = Math.max(0, baseFee - (orderOffer.applied?.waived ?? 0));
  // a loyalty reward from the card saved on this phone (the server prices it again)
  const chosen = myRewards?.choices.find((choice) => choice.ref === rewardRef && choice.enough) ?? null;
  const rewardOff = chosen ? rewardDiscount(chosen.gives, offerLines, Math.max(0, subtotal - orderDiscount)) : 0;
  const extra = orderCharges(subtotal - orderDiscount - rewardOff, mode, charges);
  const total = Math.round((subtotal - orderDiscount - rewardOff + extra.added + fee) * 100) / 100;
  const chargesNote = hasCharges(charges)
    ? t(charges.included ? 'chargesIncludedNote' : 'chargesExtra', {
        parts: [
          charges.serviceRate > 0 ? t('chargesService', { rate: charges.serviceRate }) : null,
          charges.taxRate > 0 ? t('chargesTax', { rate: charges.taxRate }) : null,
        ]
          .filter(Boolean)
          .join(t('chargesAnd')),
      })
    : null;
  const belowDeliveryMin = mode === 'delivery' && deliveryMin > 0 && subtotal < deliveryMin;
  // An order was placed and the guest came back through "العودة إلى المنيو": this page
  // is reused with its old state, so it has to hear that the cart is finished.
  useEffect(() => {
    const onCleared = (event: Event) => {
      const detail = (event as CustomEvent<{ slug?: string }>).detail;
      if (!detail?.slug || detail.slug === menu.branch.menu_slug) setCart({});
    };
    window.addEventListener('menu-cart-cleared', onCleared);
    return () => window.removeEventListener('menu-cart-cleared', onCleared);
  }, [menu.branch.menu_slug]);

  // A message about the cart only holds for the cart it was written about: change the
  // lines or the order type and it is stale, so it goes away instead of sitting there.
  useEffect(() => {
    setLocalError(null);
  }, [cart, mode]);
  // delivery and a loyalty card both need to know who and where
  const contactRequired = mode === 'delivery' || wantsCard;
  // a pickup order is called out by name at the counter
  const nameRequired = contactRequired || mode === 'pickup';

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
  const mealLine = (item: MenuItem) =>
    item.kind === 'meal' && item.components?.length
      ? item.components.map((part) => `${locale === 'en' && part.name_en ? part.name_en : part.name_ar}${part.qty > 1 ? ` ×${part.qty}` : ''}`).join(' + ')
      : null;
  const description = (item: MenuItem) =>
    (locale === 'en' ? item.description_en || item.description_ar : item.description_ar || item.description_en) || mealLine(item);
  const badgeLabel = (badge: MenuItem['badge']) =>
    badge === 'featured' ? t('featured') : badge === 'new' ? t('new') : null;
  const groupName = (group: MenuOptionGroup) => (locale === 'en' && group.name_en ? group.name_en : group.name_ar);
  const optionName = (option: MenuOptionGroup['options'][number]) =>
    locale === 'en' && option.name_en ? option.name_en : option.name_ar;

  const search = query.trim().toLowerCase();
  const matches = (item: MenuItem) =>
    !search || item.name_ar.toLowerCase().includes(search) || (item.name_en ?? '').toLowerCase().includes(search);
  const visibleSections = menu.sections.filter((section) => section.items.some(matches));
  const activeSectionObj = category === 'all' || category === 'offers' || category === 'meals' ? null : menu.sections.find((section) => section.id === category) ?? null;
  const mealItems = items.filter((item) => item.kind === 'meal');
  // an item is "on offer" when an item offer prices it lower or a quantity offer counts it
  const onOffer = (item: MenuItem, offerId: string | null) => {
    if (!offerId) return deals.has(item.id) || quantityDeals.has(item.id);
    if (deals.get(item.id)?.offer.id === offerId) return true;
    const quantity = (menu.order_offers ?? []).find((offer) => offer.id === offerId);
    return Boolean(quantity && QUANTITY_TYPES.includes(quantity.type) && inOfferSet(quantity, { item_id: item.id, section_id: item.section_id, kind: item.kind }));
  };
  // a search looks through the whole menu, whatever tab is open
  const shownItems = (
    search
      ? items
      : category === 'offers'
      ? items.filter((item) => onOffer(item, offerFilter))
      : category === 'meals'
        ? mealItems
        : activeSectionObj
          ? activeSectionObj.items
          : items.filter((item) => item.kind !== 'meal' || search)
  ).filter(matches);
  const filterOffer = offerFilter
    ? (menu.offers ?? []).find((offer) => offer.id === offerFilter) ?? (menu.order_offers ?? []).find((offer) => offer.id === offerFilter) ?? null
    : null;
  const activeTitle =
    category === 'offers'
      ? filterOffer
        ? (locale === 'en' && filterOffer.name_en ? filterOffer.name_en : filterOffer.name_ar)
        : t('offersTab')
      : category === 'meals'
        ? t('mealsTitle')
        : activeSectionObj
          ? sectionName(activeSectionObj)
          : t('allCategories');


  // a cart line opened to change its choices: saving replaces that line
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const editLine = (item: MenuItem, key: string, line: { qty: number; optionIds: string[] }) => {
    setSheet(item);
    setSheetQty(line.qty);
    setSheetError(false);
    setSheetOptions(line.optionIds);
    setEditingKey(key);
  };
  const openSheet = (item: MenuItem) => {
    setEditingKey(null);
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

  const sheetPrice = sheet ? unitOf(sheet, sheetOptions) : { unit: 0, extras: 0 };
  const sheetTotal = (sheetPrice.unit + sheetPrice.extras) * sheetQty;

  const confirmSheet = () => {
    if (!sheet) return;
    const missing = (sheet.option_groups ?? []).some(
      (group) => group.options.filter((option) => sheetOptions.includes(option.id)).length < pickRange(group).min
    );
    if (missing) {
      setSheetError(true);
      return;
    }
    if (editingKey) {
      const replaced = editingKey;
      setCart((current) => {
        const next = { ...current };
        delete next[replaced];
        const key = lineKey(sheet.id, sheetOptions);
        next[key] = { qty: (next[key]?.qty ?? 0) + sheetQty, optionIds: sheetOptions };
        return next;
      });
      setEditingKey(null);
    } else {
      add(sheet.id, sheetOptions, sheetQty);
    }
    setSheet(null);
  };

  const toggleOption = (group: MenuOptionGroup, optionId: string) => {
    setSheetError(false);
    setSheetOptions((current) => {
      if (group.kind === 'single') {
        const withoutGroup = current.filter((id) => !group.options.some((option) => option.id === id));
        return [...withoutGroup, optionId];
      }
      if (current.includes(optionId)) return current.filter((id) => id !== optionId);
      // a group with a limit ("up to 3") takes no more once it is full
      const inGroup = current.filter((id) => group.options.some((option) => option.id === id)).length;
      if (inGroup >= pickRange(group).max) return current;
      return [...current, optionId];
    });
  };


  // "required", "optional", "pick up to 3", "pick 2 to 4"
  const pickLabel = (group: MenuOptionGroup) => {
    const { min, max } = pickRange(group);
    if (group.kind === 'single' || (min <= 1 && max >= group.options.length)) return group.is_required ? t('requiredTag') : t('optionalTag');
    if (min === 0) return t('pickUpTo', { n: max });
    if (min === max) return t('pickExactly', { n: max });
    return t('pickBetween', { min, max });
  };

  const money = (value: number) => formatMoney(value, menu.merchant.currency, locale);
  // the shop's colour, softened, for tiles and selected states
  const brandSoft = `${brand}1f`;
  const sectionIcon = (section: PublicMenu['sections'][number]) => menuIcon(section.icon ?? 'other');
  const iconForItem = (item: MenuItem) => {
    // the item's own icon first, then its section's
    if (isMenuIcon(item.icon)) return menuIcon(item.icon);
    const section = menu.sections.find((entry) => entry.id === item.section_id);
    return section ? sectionIcon(section) : Utensils;
  };
  const openCheckout = () => {
    setStep('checkout');
    setOpen(true);
  };

  const cartLines = (
    <div className="space-y-2.5">
      {cartTrimmed ? (
        <p role="status" className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900">
          {t('soldOutRemoved')}
        </p>
      ) : null}
      {lines.map(([key, line]) => {
        const [itemId] = key.split('|');
        const item = byId.get(itemId);
        if (!item) return null;
        const chosen = line.optionIds.map((id) => optionOf(itemId, id)).filter(Boolean);
        return (
          <div key={key} className={`flex items-start justify-between gap-3 rounded-xl p-3 ${skin.soft}`}>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-bold">{name(item)}</p>
              {chosen.length ? (
                <p className={`mt-0.5 text-xs leading-5 ${skin.muted}`}>{chosen.map((entry) => optionName(entry!.option)).join('، ')}</p>
              ) : null}
              {item.option_groups?.length ? (
                <button type="button" data-testid="cart-line-edit" onClick={() => editLine(item, key, line)} className="mt-1 text-xs font-bold underline-offset-2 hover:underline" style={{ color: brand }}>
                  {t('editChoices')}
                </button>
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

  // what an order offer does, in the guest's words
  const giftName = (offer: OrderOffer) => (locale === 'en' && offer.gift_name_en ? offer.gift_name_en : offer.gift_name_ar) ?? '';
  const setLabel = (offer: OrderOffer) => {
    const names = [
      ...(offer.target_sections ?? []).map((id) => menu.sections.find((section) => section.id === id)).filter(Boolean).map((section) => sectionName(section!)),
      ...(offer.target_items ?? []).map((id) => byId.get(id)).filter(Boolean).map((item) => name(item!)),
    ];
    return names.length ? t('fromSet', { names: names.slice(0, 3).join('، ') }) : '';
  };
  const offerEffect = (offer: OrderOffer): string =>
    offer.type === 'buy_x_get_y'
      ? `${t(offer.same_item ? 'effectBuyGetSame' : 'effectBuyGet', { buy: Number(offer.buy_qty ?? 1), get: Number(offer.get_qty ?? 1) })}${setLabel(offer)}`
      : offer.type === 'bundle_price'
        ? `${t('effectBundle', { n: Number(offer.bundle_qty ?? 2), price: money(Number(offer.bundle_price ?? 0)) })}${setLabel(offer)}`
        : offer.type === 'free_delivery'
      ? t('effectFreeDelivery')
      : offer.type === 'gift'
        ? t('effectGift', { item: giftName(offer) })
        : offer.kind === 'amount'
          ? t('effectAmount', { amount: money(Number(offer.value ?? 0)) })
          : offer.max_discount
            ? t('effectPercentCapped', { percent: Number(offer.value ?? 0), max: money(offer.max_discount) })
            : t('effectPercent', { percent: Number(offer.value ?? 0) });
  const orderOfferBanner =
    count > 0 && (orderOffer.applied || orderOffer.next || orderOffer.nextUnits) ? (
      <div className="space-y-2" data-testid="order-offer-banner">
        {orderOffer.applied ? (
          <p className="rounded-xl bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-800" data-testid="order-offer-applied">
            {t('offerApplied', {
              name: locale === 'en' && orderOffer.applied.offer.name_en ? orderOffer.applied.offer.name_en : orderOffer.applied.offer.name_ar,
              effect: offerEffect(orderOffer.applied.offer),
            })}
          </p>
        ) : null}
        {orderOffer.nextUnits ? (
          <p className="rounded-xl border border-dashed px-3 py-2 text-xs font-bold" style={{ borderColor: brand }} data-testid="order-offer-units">
            {orderOffer.nextUnits.offer.type === 'buy_x_get_y'
              ? t('unitsBuyGet', { n: orderOffer.nextUnits.units, get: Number(orderOffer.nextUnits.offer.get_qty ?? 1), set: setLabel(orderOffer.nextUnits.offer) })
              : t('unitsBundle', {
                  n: orderOffer.nextUnits.units,
                  size: Number(orderOffer.nextUnits.offer.bundle_qty ?? 2),
                  price: money(Number(orderOffer.nextUnits.offer.bundle_price ?? 0)),
                  set: setLabel(orderOffer.nextUnits.offer),
                })}
          </p>
        ) : null}
        {orderOffer.next ? (
          <div className="rounded-xl border border-dashed px-3 py-2 text-xs" style={{ borderColor: brand }} data-testid="order-offer-next">
            <p className="font-bold">{t('offerRemaining', { amount: money(orderOffer.next.remaining), effect: offerEffect(orderOffer.next.offer) })}</p>
            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-black/10">
              <div
                className="h-full rounded-full"
                style={{ width: `${Math.min(100, Math.max(4, (subtotal / orderOffer.next.offer.min_subtotal) * 100))}%`, backgroundColor: brand }}
              />
            </div>
          </div>
        ) : null}
      </div>
    ) : null;

  const billOfferNote =
    offersWaitForBill && count > 0 && (menu.order_offers ?? []).some((offer) => offer.modes.includes('dine_in') && liveOrderOffers([offer], 'dine_in', clock).length > 0) ? (
      <p className="rounded-xl border border-dashed px-3 py-2 text-xs font-bold" style={{ borderColor: brand }} data-testid="offers-on-bill-note">
        {t('offersOnBillNote')}
      </p>
    ) : null;

  // outside opening hours the menu can be browsed, but nothing is sent
  const closedNow = info.hours?.open === false;
  const cartSummary = (
    <div className="space-y-3">
      {billOfferNote}
      {orderOfferBanner}
      {orderDiscount > 0 ? (
        <div className="space-y-1" data-testid="cart-step-discount">
          <div className={`flex items-center justify-between text-sm ${skin.muted}`}>
            <span>{t('subtotal')}</span>
            <span dir="ltr" className="line-through">{money(subtotal)}</span>
          </div>
          <div className="flex items-center justify-between text-sm font-bold text-emerald-700">
            <span>{orderOffer.applied?.offer.name_ar && locale !== 'en' ? orderOffer.applied.offer.name_ar : orderOffer.applied?.offer.name_en || orderOffer.applied?.offer.name_ar}</span>
            <span dir="ltr">-{money(orderDiscount)}</span>
          </div>
          <div className="flex items-center justify-between text-base font-extrabold">
            <span>{t('afterDiscount')}</span>
            <span dir="ltr" style={{ color: brand }}>{money(subtotal - orderDiscount)}</span>
          </div>
        </div>
      ) : (
        <div className="flex items-center justify-between text-base font-extrabold">
          <span>{t('subtotal')}</span>
          <span dir="ltr" style={{ color: brand }}>{money(subtotal)}</span>
        </div>
      )}
      {chargesNote ? (
        <p className={`text-xs ${skin.muted}`} data-testid="charges-note">{chargesNote}</p>
      ) : null}
      {closedNow ? (
        <p data-testid="closed-now" className="rounded-xl bg-red-50 px-3 py-2 text-xs font-bold text-red-700">
          {t('closedCantOrder', { time: info.hours?.time ?? '' })}
        </p>
      ) : null}
      <button
        type="button"
        disabled={count === 0 || closedNow}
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
                const value = (key: string) => String(data.get(key) ?? '').trim();
                const phone = value('customer_phone');
                // every rule is checked here and explained in words; the browser's own bubbles are off
                if (count === 0) {
                  setLocalError('orders.cartEmpty');
                  return;
                }
                if (mode === 'dine_in' && !value('table_label')) {
                  setLocalError('orders.tableRequired');
                  return;
                }
                if (contactRequired && value('customer_name').length < 2) {
                  setLocalError('orders.nameRequired');
                  return;
                }
                if ((contactRequired || phone) && !isValidPhone(menu.merchant.country, phone)) {
                  setLocalError('orders.phoneRequired');
                  return;
                }
                if (mode === 'delivery' && (value('delivery_area').length < 2 || value('delivery_street').length < 3)) {
                  setLocalError('orders.addressRequired');
                  return;
                }
                if (belowDeliveryMin) {
                  setLocalError('orders.deliveryMin');
                  return;
                }
                setLocalError(null);
                startTransition(() => formAction(data));
              }}
              noValidate
              className={step === 'checkout' ? 'space-y-3 p-4' : 'hidden'}
            >
              <input type="hidden" name="slug" value={menu.branch.menu_slug} />
              <input type="hidden" name="device_id" value={deviceId} />
              {chosen ? (
                <>
                  <input type="hidden" name="reward_card" value={savedCard} />
                  <input type="hidden" name="reward_ref" value={chosen.ref} />
                </>
              ) : null}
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
                    {tableKey ? <input type="hidden" name="table_key" value={tableKey} /> : null}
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
                  <span className={skin.muted}>{nameRequired ? t('nameRequired') : t('yourName')}</span>
                  <input name="customer_name" required={nameRequired} minLength={nameRequired ? 2 : undefined} autoComplete="name" className={`mt-1 w-full rounded-lg border px-3 py-2 text-sm ${skin.chip} bg-transparent`} />
                </label>
                <label className="block text-xs">
                  <span className={skin.muted}>{contactRequired ? t('phoneRequired') : t('yourPhone')}</span>
                  <input name="customer_phone" dir="ltr" inputMode="tel" autoComplete="tel" required={contactRequired} placeholder={phoneExample} onChange={(event) => {
                      setLocalError(null);
                      lookUpGuestOffers(event.target.value);
                    }} className={`mt-1 w-full rounded-lg border px-3 py-2 text-sm ${skin.chip} bg-transparent`} />
                </label>
              </div>
              {hasTargeted && !offersWaitForBill && !(orderOffer.applied && (orderOffer.applied.offer.audience ?? 'all') !== 'all') ? (
                <p data-testid="phone-offers-hint" className={`text-[11px] ${skin.muted}`}>{t('phoneForOffers')}</p>
              ) : null}

              {mode === 'delivery' ? (
                <div className="space-y-2">
                  {deliveryArea && !deliveryZones.length ? (
                    <p className={`rounded-lg border px-3 py-2 text-xs ${skin.chip}`}>
                      <span className="font-semibold">{t('deliveryAreaLabel')}:</span> {deliveryArea}
                    </p>
                  ) : null}
                  <div className="grid gap-2 sm:grid-cols-2">
                    <label className="block text-xs">
                      <span className={skin.muted}>{t('addrArea')}</span>
                      {deliveryZones.length ? (
                        <select
                          name="delivery_area"
                          required
                          data-testid="delivery-zone"
                          value={zoneName}
                          onChange={(event) => {
                            setLocalError(null);
                            setZoneName(event.target.value);
                          }}
                          className={`mt-1 w-full rounded-lg border px-3 py-2 text-sm ${skin.chip} bg-transparent`}
                        >
                          <option value="">{t('zonePick')}</option>
                          {deliveryZones.map((entry) => (
                            <option key={entry.name} value={entry.name}>
                              {entry.name} · {entry.fee > 0 ? money(entry.fee) : t('zoneFree')}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <input name="delivery_area" maxLength={80} autoComplete="address-level2" onChange={() => setLocalError(null)} placeholder={t('addrAreaPh')} className={`mt-1 w-full rounded-lg border px-3 py-2 text-sm ${skin.chip} bg-transparent`} />
                      )}
                    </label>
                    <label className="block text-xs">
                      <span className={skin.muted}>{t('addrStreet')}</span>
                      <input name="delivery_street" maxLength={160} autoComplete="street-address" onChange={() => setLocalError(null)} placeholder={t('addrStreetPh')} className={`mt-1 w-full rounded-lg border px-3 py-2 text-sm ${skin.chip} bg-transparent`} />
                    </label>
                    <label className="block text-xs">
                      <span className={skin.muted}>{t('addrFloor')}</span>
                      <input name="delivery_floor" required minLength={1} maxLength={60} placeholder={t('addrFloorPh')} className={`mt-1 w-full rounded-lg border px-3 py-2 text-sm ${skin.chip} bg-transparent`} />
                    </label>
                    <label className="block text-xs">
                      <span className={skin.muted}>{t('addrLandmark')}</span>
                      <input name="delivery_landmark" maxLength={120} placeholder={t('addrLandmarkPh')} className={`mt-1 w-full rounded-lg border px-3 py-2 text-sm ${skin.chip} bg-transparent`} />
                    </label>
                  </div>
                  {deliveryMin > 0 ? (
                    <p className={`text-[11px] ${belowDeliveryMin ? 'font-semibold text-destructive' : skin.muted}`}>
                      {t('deliveryMinNote', { amount: formatMoney(deliveryMin, menu.merchant.currency, locale) })}
                    </p>
                  ) : null}
                </div>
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
                    { example: phoneExample, amount: formatMoney(deliveryMin, menu.merchant.currency, locale) }
                  )}
                </p>
              ) : null}

              {!extra.included && extra.service > 0 ? (
                <div className={`flex items-center justify-between text-xs ${skin.muted}`} data-testid="cart-service">
                  <span>{t('service', { rate: extra.serviceRate })}</span>
                  <span dir="ltr">{formatMoney(extra.service, menu.merchant.currency, locale)}</span>
                </div>
              ) : null}
              {!extra.included && extra.tax > 0 ? (
                <div className={`flex items-center justify-between text-xs ${skin.muted}`} data-testid="cart-tax">
                  <span>{t('tax', { rate: extra.taxRate })}</span>
                  <span dir="ltr">{formatMoney(extra.tax, menu.merchant.currency, locale)}</span>
                </div>
              ) : null}
              {orderOfferBanner}
              {myRewards ? (
                <div className="space-y-2 rounded-xl border p-3" style={{ borderColor: brand }} data-testid="cart-rewards">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="flex items-center gap-1.5 font-bold">
                      <Gift className="h-4 w-4" style={{ color: brand }} />
                      {t('myRewardsTitle')}
                    </span>
                    <span className={skin.muted} data-testid="cart-rewards-balance">
                      {myRewards.unit === 'stamps' ? t('rewardStampsHave', { n: myRewards.available }) : t('rewardPointsHave', { n: myRewards.available })}
                    </span>
                  </div>
                  {myRewards.choices.map((choice) => {
                    const on = chosen?.ref === choice.ref;
                    const needItem = choice.gives.kind === 'item' ? byId.get(choice.gives.item_id) ?? null : null;
                    const missing =
                      on &&
                      ((choice.gives.kind === 'item' && !offerLines.some((line) => line.item_id === (choice.gives as { item_id: string }).item_id)) ||
                        (choice.gives.kind === 'section' && !offerLines.some((line) => line.section_id === (choice.gives as { section_id: string }).section_id)));
                    return (
                      <div key={choice.ref} className={`rounded-lg border px-2.5 py-2 text-xs ${on ? '' : skin.chip}`} style={on ? { borderColor: brand } : undefined} data-testid="cart-reward">
                        <div className="flex items-center justify-between gap-2">
                          <span className="min-w-0">
                            <span className="block font-bold">{choice.title}</span>
                            <span className={skin.muted}>{choice.unit === 'stamps' ? t('rewardCostStamps', { n: choice.cost }) : t('rewardCostPoints', { n: choice.cost })}</span>
                          </span>
                          {choice.enough ? (
                            <button
                              type="button"
                              onClick={() => setRewardRef(on ? '' : choice.ref)}
                              className="shrink-0 rounded-lg px-3 py-1.5 font-bold"
                              style={on ? { backgroundColor: brand, color: onBrandText } : { border: `1px solid ${brand}`, color: brand }}
                              data-testid="cart-reward-use"
                              aria-pressed={on}
                            >
                              {on ? t('rewardUsed') : t('rewardUse')}
                            </button>
                          ) : (
                            <span className={`shrink-0 ${skin.muted}`}>{t('rewardNeedMore', { n: choice.cost - myRewards.available })}</span>
                          )}
                        </div>
                        {missing ? (
                          <p className="mt-1.5 flex flex-wrap items-center gap-2 font-semibold text-amber-700" data-testid="cart-reward-missing">
                            {needItem ? t('rewardAddItem', { item: name(needItem) }) : t('rewardAddFromSection')}
                            {needItem ? (
                              <button type="button" onClick={() => openSheet(needItem)} className="rounded-md border px-2 py-0.5" style={{ borderColor: brand, color: brand }}>
                                {t('rewardAddItemButton')}
                              </button>
                            ) : null}
                          </p>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              ) : null}
              {rewardOff > 0 ? (
                <div className="flex items-center justify-between text-xs font-bold text-violet-700" data-testid="cart-reward-discount">
                  <span>{t('rewardLine', { title: chosen?.title ?? '' })}</span>
                  <span dir="ltr">-{formatMoney(rewardOff, menu.merchant.currency, locale)}</span>
                </div>
              ) : null}
              {orderDiscount > 0 ? (
                <div className="flex items-center justify-between text-xs font-bold text-emerald-700" data-testid="cart-order-discount">
                  <span>{t('orderDiscountLine', { name: offerInLine(orderOffer.applied?.offer.name_ar) })}</span>
                  <span dir="ltr">-{formatMoney(orderDiscount, menu.merchant.currency, locale)}</span>
                </div>
              ) : null}
              {orderOffer.applied?.offer.type === 'gift' ? (
                <div className="flex items-center justify-between text-xs font-bold text-emerald-700" data-testid="cart-gift">
                  <span>{t('giftLine', { item: giftName(orderOffer.applied.offer) })}</span>
                  <span>{t('free')}</span>
                </div>
              ) : null}
              {baseFee > 0 ? (
                <div className={`flex items-center justify-between text-xs ${skin.muted}`} data-testid="cart-delivery">
                  <span>{t('deliveryFee')}</span>
                  {fee < baseFee ? (
                    <span className="font-bold text-emerald-700">
                      <span dir="ltr" className="me-1 font-normal line-through opacity-70">{formatMoney(baseFee, menu.merchant.currency, locale)}</span>
                      {fee > 0 ? <span dir="ltr">{formatMoney(fee, menu.merchant.currency, locale)}</span> : t('free')}
                    </span>
                  ) : (
                    <span dir="ltr">{formatMoney(fee, menu.merchant.currency, locale)}</span>
                  )}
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
  const display = '[font-family:var(--menu-font-display)]';
  const radius = 'rounded-[var(--menu-radius)]';
  const chipClass = 'inline-flex items-center gap-1.5 rounded-xl border border-[var(--menu-border)] bg-[var(--menu-card)] px-3 py-1.5 text-xs font-bold';
  const offerItemCount = items.filter((item) => onOffer(item, null)).length;
  const categories = [
    { id: 'all', label: t('allCategories'), Icon: Sparkles, count: items.filter(matches).length },
    ...(offerItemCount ? [{ id: 'offers', label: t('offersTab'), Icon: BadgePercent, count: offerItemCount }] : []),
    ...(mealItems.length ? [{ id: 'meals', label: t('mealsTitle'), Icon: UtensilsCrossed, count: mealItems.length }] : []),
    ...visibleSections.map((section) => ({ id: section.id, label: sectionName(section), Icon: sectionIcon(section), count: section.items.filter(matches).length })),
  ];
  const pickCategory = (id: string) => {
    setCategory(id);
    setOfferFilter(null);
    document.getElementById('menu-items')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const logo = (size: string, round = false) => (
    <div className={`${size} shrink-0 overflow-hidden border border-[var(--menu-border)] bg-white p-1.5 shadow-md ${round ? 'rounded-full' : 'rounded-2xl'}`}>
      {menu.merchant.logo_url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={menu.merchant.logo_url} alt="" className={`h-full w-full object-contain ${round ? 'rounded-full' : 'rounded-xl'}`} />
      ) : (
        <span className={`grid h-full w-full place-items-center text-3xl font-black ${round ? 'rounded-full' : 'rounded-xl'}`} style={{ backgroundColor: brand, color: onBrandText }}>
          {menu.merchant.name.trim().slice(0, 1)}
        </span>
      )}
    </div>
  );

  const tableBadge = initialTable ? (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--menu-border)] bg-[var(--menu-card)] px-3 py-1 text-xs font-bold">
      <span className="h-2 w-2 rounded-full bg-emerald-500" />
      {ordersEnabled ? t('tableOpen', { n: initialTable }) : t('tableNumber', { n: initialTable })}
    </span>
  ) : null;

  const infoChips =
    menu.rating || info.prep || place || menu.branch.address || info.hours || menu.branch.phone || bookHref || socials.length ? (
      <div className={`flex flex-wrap items-center gap-2 ${template.header === 'centered' ? 'justify-center' : ''}`}>
        {menu.rating ? (
          <span className={chipClass}>
            <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
            <span dir="ltr">{menu.rating.average.toFixed(1)}</span>
            <span className={skin.muted}>({t('ratingsCount', { n: menu.rating.count })})</span>
          </span>
        ) : null}
        {info.prep ? (
          <span className={chipClass}>
            <Clock className="h-3.5 w-3.5" style={{ color: brand }} />
            {t('prepRange', { range: info.prep })}
          </span>
        ) : null}
        {place || menu.branch.address || info.hours ? (
          <span className={`${chipClass} flex-wrap`}>
            <MapPin className="h-3.5 w-3.5" style={{ color: brand }} />
            {[place || null, menu.branch.address].filter(Boolean).join(' · ')}
            {info.hours ? (
              <span className={info.hours.open ? 'text-emerald-600' : 'text-red-500'}>
                {place || menu.branch.address ? '· ' : ''}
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
        {/* The shop's contact number is not shown to guests: /settings promises the owner
            that this field never reaches a customer. Guests reach the shop through the
            order, the booking and the waiter call. */}
        {bookHref ? (
          <a
            href={bookHref}
            data-testid="menu-book-table"
            className={`${chipClass} font-extrabold`}
            style={{ color: brand, borderColor: brand }}
          >
            <CalendarCheck className="h-3.5 w-3.5" />
            {t('bookTable')}
          </a>
        ) : null}
        {socials.map((social) => (
          <a key={social.key} href={social.href} target="_blank" rel="noopener noreferrer" data-testid="menu-social" className={`${chipClass} font-bold`}>
            <ExternalLink className="h-3.5 w-3.5" style={{ color: brand }} />
            {t(`social.${social.key}`)}
          </a>
        ))}
      </div>
    ) : null;

  const searchBox =
    items.length > 6 ? (
      <div className="relative">
        <Search className={`pointer-events-none absolute start-3.5 top-1/2 h-4 w-4 -translate-y-1/2 ${skin.muted}`} />
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={t('searchPlaceholder')}
          aria-label={t('searchPlaceholder')}
          className={`w-full rounded-xl border border-[var(--menu-border)] bg-[var(--menu-soft)] py-2.5 pe-4 ps-10 text-sm text-[var(--menu-fg)] outline-none transition placeholder:text-[var(--menu-muted)] focus:bg-[var(--menu-card)]`}
        />
      </div>
    ) : null;

  /* ---------------- headers ---------------- */
  const heroCover = (
    <section className="border-b border-[var(--menu-border)] bg-[var(--menu-card)]">
      {/* on a computer the photo sits at the content's width (about 3:1), so far less of it is cut */}
      <div className={cover ? 'mx-auto w-full max-w-6xl sm:px-8 sm:pt-5' : ''}>
        <div
          className={`relative w-full overflow-hidden ${cover ? 'h-44 sm:aspect-[3/1] sm:h-auto sm:rounded-2xl' : 'h-36 sm:h-48'}`}
          style={{ background: heroGradient }}
        >
          {cover ? (
            <>
              <MenuCover src={cover} look={coverLook} />
              {/* a light shade at the top only, so the buttons there stay readable */}
              <div aria-hidden className="absolute inset-x-0 top-0 h-20 bg-gradient-to-b from-black/35 to-transparent" />
            </>
          ) : (
            <div aria-hidden className="absolute inset-0 opacity-20" style={{ backgroundImage: 'radial-gradient(#ffffff 1.2px, transparent 1.2px)', backgroundSize: '20px 20px' }} />
          )}
          <div className={`absolute inset-x-0 top-3.5 mx-auto flex w-full items-center justify-between px-4 ${cover ? '' : 'max-w-6xl sm:px-8'}`}>
            {tableBadge ?? <span />}
            <span className="rounded-full bg-white/95 text-slate-800 shadow-sm [&_button]:border-0 [&_button]:bg-transparent [&_button]:text-slate-800">{localeSwitcher}</span>
          </div>
        </div>
      </div>
      <div className="mx-auto w-full max-w-6xl px-4 pb-5 sm:px-8">
        <div className="relative z-10 -mt-10 flex flex-col gap-3.5 sm:-mt-12">
          <div className="flex items-end gap-3.5">
            {logo('h-20 w-20 sm:h-24 sm:w-24')}
            <h1 className={`min-w-0 flex-1 pb-1 text-xl font-black leading-snug sm:text-3xl ${display}`}>{menu.merchant.name}</h1>
          </div>
          {welcome ? <p className={`text-sm font-semibold leading-7 ${skin.muted}`}>{welcome}</p> : null}
          {infoChips ? <div className="border-t border-[var(--menu-border)] pt-3">{infoChips}</div> : null}
          {searchBox}
        </div>
      </div>
    </section>
  );

  const heroCentered = (
    <section className={`border-b border-[var(--menu-border)] ${template.framed ? '' : 'bg-[var(--menu-card)]'}`}>
      {cover ? (
        <div className="mx-auto w-full max-w-6xl sm:px-8 sm:pt-5">
          <div className="relative h-40 w-full overflow-hidden sm:aspect-[3/1] sm:h-auto sm:rounded-2xl">
            <MenuCover src={cover} look={coverLook} />
          </div>
        </div>
      ) : null}
      <div className="mx-auto flex w-full max-w-6xl items-center justify-between px-4 pt-4 sm:px-8">
        {tableBadge ?? <span />}
        <span className="[&_button]:border-[var(--menu-border)] [&_button]:text-[var(--menu-fg)]">{localeSwitcher}</span>
      </div>
      <div className="mx-auto flex w-full max-w-3xl flex-col items-center gap-4 px-4 pb-8 pt-4 text-center sm:px-8">
        <div className={cover ? '-mt-14' : ''}>{logo('h-20 w-20', true)}</div>
        <div>
          <h1 className={`${display} text-4xl font-bold leading-tight sm:text-5xl`} style={{ color: template.numbered || template.card === 'list' ? brand : undefined }}>
            {menu.merchant.name}
          </h1>
          {welcome ? <p className={`mx-auto mt-3 max-w-xl text-sm leading-7 ${skin.muted}`}>{welcome}</p> : null}
        </div>
        {template.card === 'list' ? <span aria-hidden className="h-px w-24" style={{ backgroundColor: 'var(--menu-accent)' }} /> : null}
        {infoChips}
        {searchBox ? <div className="w-full max-w-xl">{searchBox}</div> : null}
      </div>
    </section>
  );

  const heroSplit = (
    <section className="mx-auto w-full max-w-6xl px-4 pt-5 sm:px-8 sm:pt-8">
      <div className="mb-4 flex items-center justify-between">
        {tableBadge ?? <span />}
        <span className="[&_button]:border-[var(--menu-border)] [&_button]:text-[var(--menu-fg)]">{localeSwitcher}</span>
      </div>
      <div className={`grid overflow-hidden border border-[var(--menu-border)] bg-[var(--menu-card)] md:grid-cols-12 ${radius}`}>
        <div className="flex flex-col justify-center gap-4 p-6 md:col-span-7 md:p-10">
          <div className="flex items-center gap-3">
            {logo('h-14 w-14')}
            {welcome ? <span className="text-xs font-bold" style={{ color: brand }}>{welcome}</span> : null}
          </div>
          <h1 className={`${display} text-3xl font-bold leading-tight sm:text-4xl`}>{menu.merchant.name}</h1>
          {infoChips}
          {searchBox}
        </div>
        <div className={`relative order-first min-h-44 md:order-none md:col-span-5 md:min-h-56 ${cover ? 'block' : 'hidden md:block'}`} style={{ background: heroGradient }}>
          {cover ? (
            <MenuCover src={cover} look={coverLook} />
          ) : (
            <>
              <div aria-hidden className="absolute inset-0 opacity-20" style={{ backgroundImage: 'radial-gradient(#ffffff 1.2px, transparent 1.2px)', backgroundSize: '20px 20px' }} />
              <span className="absolute inset-0 grid place-items-center text-[120px] font-black text-white/25">{menu.merchant.name.trim().slice(0, 1)}</span>
            </>
          )}
        </div>
      </div>
    </section>
  );

  const heroCompact = (
    <section className="border-b border-[var(--menu-border)] bg-[var(--menu-card)]">
      {info.promo && template.nav === 'tiles' ? (
        <p className="px-4 py-2 text-center text-xs font-bold" style={{ backgroundColor: brand, color: onBrandText }}>
          {info.promo.title}
          {info.promo.text ? ` · ${info.promo.text}` : ''}
        </p>
      ) : null}
      {cover ? (
        <div className="mx-auto w-full max-w-6xl sm:px-8 sm:pt-4">
          <div className="relative h-32 w-full overflow-hidden sm:aspect-[4/1] sm:h-auto sm:rounded-2xl">
            <MenuCover src={cover} look={coverLook} />
          </div>
        </div>
      ) : null}
      <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-8">
        <div className="flex min-w-0 items-center gap-3">
          {logo('h-11 w-11')}
          <div className="min-w-0">
            <h1 className={`${display} truncate text-lg font-extrabold leading-tight`}>{menu.merchant.name}</h1>
            {welcome ? <p className={`truncate text-[11px] ${skin.muted}`}>{welcome}</p> : null}
          </div>
        </div>
        <div className="flex items-center gap-2">
          {tableBadge}
          <span className="[&_button]:border-[var(--menu-border)] [&_button]:text-[var(--menu-fg)]">{localeSwitcher}</span>
        </div>
      </div>
      {infoChips || searchBox ? (
        <div className="mx-auto w-full max-w-6xl space-y-3 px-4 pb-4 sm:px-8">
          {infoChips}
          {searchBox}
        </div>
      ) : null}
    </section>
  );

  const hero = { cover: heroCover, centered: heroCentered, split: heroSplit, compact: heroCompact }[template.header];

  /* ---------------- category navigation ---------------- */
  const navPills = (
    <nav aria-label={t('categories')} className={`sticky top-0 z-20 border-b border-[var(--menu-border)] bg-[var(--menu-card)] shadow-sm ${template.nav === 'sidebar' ? 'lg:hidden' : ''}`}>
      <div className="no-scrollbar mx-auto flex w-full max-w-6xl items-center gap-2 overflow-x-auto px-4 py-3 sm:px-8">
        {categories.map(({ id, label, Icon }) => {
          const current = id === category;
          return (
            <button
              key={id}
              type="button"
              aria-pressed={current}
              onClick={() => pickCategory(id)}
              className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-4 py-2 text-xs font-extrabold transition ${current ? 'shadow-sm' : 'bg-[var(--menu-soft)] text-[var(--menu-fg)] hover:opacity-80'}`}
              style={current ? { backgroundColor: brand, color: onBrandText } : undefined}
            >
              <Icon className="h-4 w-4" />
              {label}
            </button>
          );
        })}
      </div>
    </nav>
  );

  const navUnderline = (
    <nav aria-label={t('categories')} className="sticky top-0 z-20 border-b border-[var(--menu-border)] bg-[var(--menu-bg)]">
      <div className="no-scrollbar mx-auto flex w-full max-w-4xl justify-start gap-7 overflow-x-auto px-4 sm:justify-center sm:px-8">
        {categories.map(({ id, label }) => {
          const current = id === category;
          return (
            <button
              key={id}
              type="button"
              aria-pressed={current}
              onClick={() => pickCategory(id)}
              className={`relative shrink-0 whitespace-nowrap py-3.5 text-sm transition ${current ? 'font-bold' : `font-medium ${skin.muted}`}`}
            >
              {label}
              <span aria-hidden className="absolute inset-x-0 -bottom-px h-0.5" style={{ backgroundColor: brand, opacity: current ? 1 : 0 }} />
            </button>
          );
        })}
      </div>
    </nav>
  );

  const navTiles = (
    <nav aria-label={t('categories')} className="sticky top-0 z-20 border-b border-[var(--menu-border)] bg-[var(--menu-bg)]">
      <div className="no-scrollbar mx-auto flex w-full max-w-6xl gap-3 overflow-x-auto px-4 py-3 sm:px-8">
        {categories.map(({ id, label, Icon }) => {
          const current = id === category;
          return (
            <button
              key={id}
              type="button"
              aria-pressed={current}
              onClick={() => pickCategory(id)}
              className={`flex min-w-[8.5rem] shrink-0 items-center gap-3 border p-3 text-start transition ${radius} ${current ? 'border-transparent shadow-md' : 'border-[var(--menu-border)] bg-[var(--menu-card)]'}`}
              style={current ? { backgroundColor: brand, color: onBrandText } : undefined}
            >
              <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-lg ${current ? 'bg-white/15' : 'bg-[var(--menu-soft)]'}`}>
                <Icon className="h-5 w-5" />
              </span>
              <span className={`${display} text-sm font-extrabold leading-tight`}>{label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );

  const sidebar = (
    <aside className={`sticky top-4 hidden self-start border border-[var(--menu-border)] bg-[var(--menu-card)] p-4 lg:block ${radius}`}>
      <p className={`mb-3 text-xs font-bold ${skin.muted}`}>{t('categories')}</p>
      <div className="space-y-1">
        {categories.map(({ id, label, count: n }) => {
          const current = id === category;
          return (
            <button
              key={id}
              type="button"
              aria-pressed={current}
              onClick={() => pickCategory(id)}
              className={`flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-sm transition ${current ? 'font-bold' : 'hover:bg-[var(--menu-soft)]'}`}
              style={current ? { backgroundColor: brand, color: onBrandText } : undefined}
            >
              <span>{label}</span>
              <span className="num text-xs opacity-70">{n}</span>
            </button>
          );
        })}
      </div>
    </aside>
  );

  const nav = template.nav === 'underline' ? navUnderline : template.nav === 'tiles' ? navTiles : navPills;

  /* ---------------- items ---------------- */
  const itemExtras = (item: MenuItem, center = false) => {
    const badge = badgeLabel(item.badge);
    const meal = item.kind === 'meal';
    const deal = quantityDeals.get(item.id);
    if (!meal && !deal && !badge && !(showCalories && item.calories) && !(showPrepTime && item.prep_minutes)) return null;
    return (
      <div className={`mb-1 flex flex-wrap items-center gap-1.5 ${center ? 'justify-center' : ''}`}>
        {deal ? (
          <span className="rounded-md bg-red-600 px-2 py-0.5 text-[10px] font-extrabold text-white" data-testid="quantity-tag">
            {deal.type === 'buy_x_get_y'
              ? t('tagBuyGet', { buy: Number(deal.buy_qty ?? 1), get: Number(deal.get_qty ?? 1) })
              : t('tagBundle', { n: Number(deal.bundle_qty ?? 2), price: money(Number(deal.bundle_price ?? 0)) })}
          </span>
        ) : null}
        {meal ? (
          <span className="rounded-md px-2 py-0.5 text-[10px] font-extrabold" style={{ backgroundColor: brand, color: onBrandText }} data-testid="meal-tag">
            {t('mealTag')}
          </span>
        ) : null}
        {meal && item.save_amount ? (
          <span className="rounded-md bg-red-600 px-2 py-0.5 text-[10px] font-extrabold text-white" data-testid="meal-save">
            {t('mealSave', { amount: money(item.save_amount) })}
          </span>
        ) : null}
        {badge ? (
          <span className="rounded-md px-2 py-0.5 text-[10px] font-extrabold" style={{ backgroundColor: brandSoft, color: brand }}>
            {badge}
          </span>
        ) : null}
        {showCalories && item.calories ? <span className={`text-[11px] font-semibold ${skin.muted}`}>{t('calories', { n: item.calories })}</span> : null}
        {showPrepTime && item.prep_minutes ? (
          <span className={`inline-flex items-center gap-1 text-[11px] font-semibold ${skin.muted}`}>
            <Clock className="h-3 w-3" />
            {item.prep_minutes} {t('minutesShort')}
          </span>
        ) : null}
      </div>
    );
  };

  const addControl = (item: MenuItem, solid = false) => {
    if (!ordersEnabled) return null;
    const qty = Object.entries(cart)
      .filter(([key]) => key === item.id || key.startsWith(`${item.id}|`))
      .reduce((sum, [, line]) => sum + line.qty, 0);
    // an item with add-ons or choices opens its sheet again, so the guest sees them for the second one too
    const hasChoices = (item.option_groups ?? []).length > 0;
    const quickAdd = () =>
      add(item.id, (item.option_groups ?? []).flatMap((group) => group.options.filter((option) => option.is_default).map((option) => option.id)));
    const colors = solid ? { backgroundColor: brand, color: onBrandText } : { backgroundColor: brandSoft, color: brand };
    if (qty > 0) {
      return (
        <span className="flex items-center gap-1 rounded-xl p-0.5" style={colors} onClick={(event) => event.stopPropagation()}>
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
          <button type="button" aria-label={t('increase')} onClick={() => (hasChoices ? openSheet(item) : quickAdd())} className="grid h-7 w-7 place-items-center rounded-lg">
            <Plus className="h-3.5 w-3.5" />
          </button>
        </span>
      );
    }
    return (
      <button
        type="button"
        aria-label={t('addToOrder')}
        onClick={(event) => {
          event.stopPropagation();
          openSheet(item);
        }}
        className="inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-extrabold transition"
        style={colors}
      >
        <Plus className="h-3.5 w-3.5" />
        {t('add')}
      </button>
    );
  };

  const picture = (item: MenuItem, className: string) => (
    <div className={`grid shrink-0 place-items-center overflow-hidden bg-[var(--menu-soft)] ${className}`}>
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
  );

  // the price, and when an offer is on: the old price struck through and the offer's badge
  const priceTag = (item: MenuItem, className: string, color: string = brand) => {
    const from = fromPrice(item);
    if (from) {
      return (
        <span className="inline-flex shrink-0 flex-wrap items-baseline justify-end gap-x-1.5" data-testid="from-price">
          <span className={className} style={{ color }}>
            {t('fromPrice', { price: money(from.now) })}
          </span>
          {from.now < from.was ? <span dir="ltr" className={`text-[11px] line-through ${skin.muted}`}>{money(from.was)}</span> : null}
        </span>
      );
    }
    const deal = deals.get(item.id);
    if (!deal) {
      return (
        <span dir="ltr" className={className} style={{ color }}>
          {money(item.price)}
        </span>
      );
    }
    return (
      <span dir="ltr" className="inline-flex shrink-0 flex-wrap items-baseline justify-end gap-x-1.5" data-testid="deal-price">
        <span className={className} style={{ color }}>{money(deal.price)}</span>
        <span className={`text-[11px] line-through ${skin.muted}`}>{money(item.price)}</span>
        <span className="rounded bg-red-600 px-1 py-px text-[10px] font-black text-white">{offerBadge(deal.offer, money)}</span>
      </span>
    );
  };

  const cardRow = (item: MenuItem) => (
    <article
      key={item.id}
      className={`group flex cursor-pointer items-stretch gap-3.5 border border-[var(--menu-border)] bg-[var(--menu-card)] p-3.5 shadow-sm transition hover:shadow-md ${radius}`}
      onClick={() => openSheet(item)}
    >
      <div className="flex min-w-0 flex-1 flex-col justify-between">
        <div>
          {itemExtras(item)}
          <h3 className={`${display} text-sm font-black leading-snug`}>{name(item)}</h3>
          {description(item) ? <p className={`mt-1 line-clamp-2 text-xs leading-relaxed ${skin.muted}`}>{description(item)}</p> : null}
        </div>
        <div className="mt-3 flex items-center justify-between border-t border-[var(--menu-border)] pt-2.5">
          {priceTag(item, 'num text-sm font-black')}
          {addControl(item)}
        </div>
      </div>
      {picture(item, `h-24 w-24 self-center border border-[var(--menu-border)] sm:h-28 sm:w-28 ${radius}`)}
    </article>
  );

  const cardTile = (item: MenuItem) => (
    <article
      key={item.id}
      className={`group flex cursor-pointer flex-col overflow-hidden border border-[var(--menu-border)] bg-[var(--menu-card)] shadow-sm transition hover:shadow-md ${radius}`}
      onClick={() => openSheet(item)}
    >
      {picture(item, 'aspect-[4/3] w-full')}
      <div className="flex flex-1 flex-col p-4">
        {itemExtras(item)}
        <div className="flex items-start justify-between gap-3">
          <h3 className={`${display} text-base font-extrabold leading-snug`}>{name(item)}</h3>
          {priceTag(item, 'num shrink-0 text-base font-black')}
        </div>
        {description(item) ? <p className={`mt-1.5 line-clamp-2 text-xs leading-relaxed ${skin.muted}`}>{description(item)}</p> : null}
        <div className="mt-auto flex justify-end pt-3">{addControl(item, template.id === 'fastfood')}</div>
      </div>
    </article>
  );

  const cardList = (item: MenuItem) => (
    <article key={item.id} className="group cursor-pointer border-b border-[var(--menu-border)] py-4 last:border-b-0" onClick={() => openSheet(item)}>
      <div className="flex items-baseline gap-3">
        <h3 className={`${display} text-lg font-bold leading-snug`}>{name(item)}</h3>
        <span aria-hidden className="mb-1 flex-1 border-b border-dotted border-[var(--menu-muted)] opacity-50" />
        {priceTag(item, 'num shrink-0 text-base font-bold', 'var(--menu-accent)')}
      </div>
      <div className="mt-1 flex items-start justify-between gap-4">
        <div className="min-w-0">
          {description(item) ? <p className={`text-sm leading-7 ${skin.muted}`}>{description(item)}</p> : null}
          {itemExtras(item)}
        </div>
        <div className="shrink-0 pt-1">{addControl(item)}</div>
      </div>
    </article>
  );

  const renderCard = { row: cardRow, tile: cardTile, list: cardList }[template.card];
  const gridClass =
    template.card === 'list'
      ? `grid gap-x-12 md:grid-cols-2`
      : template.card === 'tile'
        ? 'grid gap-4 sm:grid-cols-2 xl:grid-cols-3'
        : template.nav === 'sidebar'
          ? 'grid gap-4 md:grid-cols-2'
          : 'grid gap-4 md:grid-cols-2 xl:grid-cols-3';

  const groups =
    template.grouped && category === 'all' && !search
      ? visibleSections
          .map((section) => ({ section, list: section.items.filter((item) => item.kind !== 'meal').filter(matches) }))
          .filter((group) => group.list.length > 0)
      : null;

  /*
   * Today's offers as one row of cards of one shape: the big figure first
   * (-20%, 2+1, free), the offer's name, one short line, and a way in. Each kind
   * keeps one colour, so guests tell them apart before reading.
   */
  const liveOffers = (menu.offers ?? []).filter((offer) => [...deals.values()].some((deal) => deal.offer.id === offer.id));
  const menuOrderOffers = (menu.order_offers ?? []).filter(
    (offer) =>
      // a first-order offer is shown to everyone (it brings new guests in); other
      // targeted offers only once the guest's number fits them
      (forGuest(offer) || offer.audience === 'first_order') &&
      offer.modes.some((way) => liveOrderOffers([offer], way, clock).length > 0) &&
      (offer.type !== 'gift' || offer.gift_price !== null) &&
      (offer.type !== 'free_delivery' || deliveryEnabled)
  );
  const HUES: Record<string, string> = {
    items: '#E03131',
    buy_x_get_y: '#E8590C',
    bundle_price: '#E8590C',
    order_discount: '#7048E8',
    free_delivery: '#0C8599',
    gift: '#C2255C',
  };
  const offerName = (offer: { name_ar: string; name_en: string | null }) => (locale === 'en' && offer.name_en ? offer.name_en : offer.name_ar);
  const namesOf = (ids: string[], sectionIds: string[]) => {
    const names = [
      ...sectionIds.map((id) => menu.sections.find((section) => section.id === id)).filter(Boolean).map((section) => sectionName(section!)),
      ...ids.map((id) => byId.get(id)).filter(Boolean).map((item) => name(item!)),
    ];
    return names.length > 2 ? `${names.slice(0, 2).join('، ')} +${names.length - 2}` : names.join('، ');
  };
  const overLine = (min: number) => (min > 0 ? t('overShort', { amount: money(min) }) : t('anyOrderShort'));
  type OfferCard = { id: string; hue: string; big: React.ReactNode; title: string; line: string; cta?: { label: string; onClick: () => void } };
  const showOffer = (id: string) => {
    setCategory('offers');
    setOfferFilter(id);
    document.getElementById('menu-items')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  const offerCards: OfferCard[] = [
    ...(info.promo
      ? [
          {
            id: 'promo',
            hue: brand,
            big: <Gift className="h-7 w-7" />,
            title: info.promo.title,
            line: info.promo.text ?? '',
            cta:
              info.promo.sectionId && menu.sections.some((section) => section.id === info.promo!.sectionId)
                ? { label: t('seeItemsPlain'), onClick: () => pickCategory(info.promo!.sectionId!) }
                : undefined,
          },
        ]
      : []),
    ...liveOffers.map((offer) => {
      const count = items.filter((item) => deals.get(item.id)?.offer.id === offer.id).length;
      return {
        id: offer.id,
        hue: HUES.items,
        big: <bdi dir="ltr">{offerBadge(offer, money)}</bdi>,
        title: offerName(offer),
        line: offer.scope === 'all' ? t('wholeMenuShort') : namesOf(offer.item_ids, offer.section_ids),
        cta: { label: t('seeItems', { n: count }), onClick: () => showOffer(offer.id) },
      };
    }),
    ...menuOrderOffers.map((offer): OfferCard => {
      const card = orderOfferCard(offer);
      const audience = offer.audience ?? 'all';
      if (audience === 'all') return card;
      const who = t(`audience.${audience}` as never, { days: Number(offer.audience_days ?? 30), amount: money(Number(offer.audience_amount ?? 0)) } as never);
      return { ...card, line: card.line ? `${who} · ${card.line}` : who };
    }),
  ];
  function orderOfferCard(offer: OrderOffer): OfferCard {
    {
      if (offer.type === 'buy_x_get_y' || offer.type === 'bundle_price') {
        const set = namesOf(offer.target_items ?? [], offer.target_sections ?? []);
        return {
          id: offer.id,
          hue: HUES[offer.type],
          big:
            offer.type === 'buy_x_get_y' ? (
              <bdi dir="ltr">{`${Number(offer.buy_qty ?? 1)}+${Number(offer.get_qty ?? 1)}`}</bdi>
            ) : (
              <span>{t('bigBundle', { n: Number(offer.bundle_qty ?? 2), price: money(Number(offer.bundle_price ?? 0)) })}</span>
            ),
          title: offerName(offer),
          line:
            offer.type === 'buy_x_get_y'
              ? `${t(offer.same_item ? 'freeOfSame' : 'freeCheapest', { n: Number(offer.get_qty ?? 1) })}${set ? ` · ${set}` : ''}`
              : set || t('wholeMenuShort'),
          cta: { label: t('seeItemsPlain'), onClick: () => showOffer(offer.id) },
        };
      }
      if (offer.type === 'free_delivery') {
        return { id: offer.id, hue: HUES.free_delivery, big: <Truck className="h-7 w-7" />, title: offerName(offer), line: overLine(offer.min_subtotal) };
      }
      if (offer.type === 'gift') {
        return {
          id: offer.id,
          hue: HUES.gift,
          big: <Gift className="h-7 w-7" />,
          title: offerName(offer),
          line: `${t('giftShort', { item: giftName(offer) })} · ${overLine(offer.min_subtotal)}`,
        };
      }
      return {
        id: offer.id,
        hue: HUES.order_discount,
        big: <bdi dir="ltr">{offer.kind === 'amount' ? `-${money(Number(offer.value ?? 0))}` : `-${Number(offer.value ?? 0)}%`}</bdi>,
        title: offerName(offer),
        line: `${overLine(offer.min_subtotal)}${offer.max_discount ? ` · ${t('capShort', { max: money(offer.max_discount) })}` : ''}`,
      };
    }
  }
  const offersStrip =
    offerCards.length && !search && category === 'all' ? (
      <section data-testid="offers-strip" aria-label={t('offersToday')}>
        <div className="mb-2 flex items-baseline justify-between">
          <h2 className={`${display} text-lg font-black`}>{t('offersToday')}</h2>
          {offerItemCount ? (
            <button type="button" onClick={() => pickCategory('offers')} className={`text-xs font-bold ${skin.muted}`}>
              {t('allOffers')}
            </button>
          ) : null}
        </div>
        <div className="-mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:grid sm:grid-cols-3 sm:overflow-visible sm:px-0 lg:grid-cols-4">
          {offerCards.map((card) => (
            <div
              key={card.id}
              data-testid="offer-card"
              className={`flex w-48 shrink-0 snap-start flex-col border p-3.5 sm:w-auto ${radius}`}
              style={{ borderColor: `color-mix(in srgb, ${card.hue} 35%, transparent)`, backgroundColor: `color-mix(in srgb, ${card.hue} 9%, var(--menu-card))` }}
            >
              <span className="text-2xl font-black leading-none" style={{ color: card.hue }}>
                {card.big}
              </span>
              <span className="mt-2.5 line-clamp-2 text-sm font-extrabold leading-5">{card.title}</span>
              {card.line ? <span className={`mt-0.5 line-clamp-2 text-[11px] leading-4 ${skin.muted}`}>{card.line}</span> : null}
              {card.cta ? (
                <button type="button" onClick={card.cta.onClick} className="mt-auto pt-2.5 text-start text-[11px] font-extrabold" style={{ color: card.hue }}>
                  {card.cta.label} {locale === 'en' ? '→' : '←'}
                </button>
              ) : null}
            </div>
          ))}
        </div>
      </section>
    ) : null;

  // meals: a block of their own, a wide card each with its parts as short labels
  const mealCard = (item: MenuItem) => {
    const parts = item.components ?? [];
    const separate = item.save_amount ? priceOf(item) + item.save_amount : null;
    return (
      <article key={item.id} className={`flex gap-3 border border-[var(--menu-border)] bg-[var(--menu-card)] p-3 ${radius}`} data-testid="meal-card">
        <button type="button" onClick={() => openSheet(item)} className={`h-24 w-24 shrink-0 overflow-hidden bg-[var(--menu-soft)] ${radius}`} aria-label={name(item)}>
          {item.image_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={item.image_url} alt="" loading="lazy" className="h-full w-full object-cover" />
          ) : (
            <span className="grid h-full w-full place-items-center" style={{ color: brand }}>
              <UtensilsCrossed className="h-8 w-8" />
            </span>
          )}
        </button>
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex items-start justify-between gap-2">
            <button type="button" onClick={() => openSheet(item)} className="text-start text-sm font-extrabold">
              {name(item)}
            </button>
            {item.save_amount ? (
              <span className="shrink-0 rounded-md bg-red-600 px-1.5 py-0.5 text-[10px] font-black text-white" data-testid="meal-save">
                {t('mealSave', { amount: money(item.save_amount) })}
              </span>
            ) : null}
          </div>
          {parts.length ? (
            <div className="mt-1.5 flex flex-wrap gap-1">
              {parts.slice(0, 3).map((part, index) => (
                <span key={index} className={`rounded-md bg-[var(--menu-soft)] px-1.5 py-0.5 text-[11px] ${skin.muted}`}>
                  {locale === 'en' && part.name_en ? part.name_en : part.name_ar}
                  {part.qty > 1 ? ` ×${part.qty}` : ''}
                </span>
              ))}
              {parts.length > 3 ? <bdi dir="ltr" className={`px-1 text-[11px] ${skin.muted}`}>+{parts.length - 3}</bdi> : null}
            </div>
          ) : null}
          <div className="mt-auto flex items-end justify-between gap-2 pt-2">
            <span className="flex items-baseline gap-1.5">
              {priceTag(item, 'num text-base font-black')}
              {separate && !deals.has(item.id) ? <span className={`text-[11px] line-through ${skin.muted}`}>{money(separate)}</span> : null}
            </span>
            {addControl(item)}
          </div>
        </div>
      </article>
    );
  };
  const mealsBlock =
    mealItems.length && category === 'all' && !search ? (
      <section className="space-y-3" data-testid="meals-row">
        <div className="flex items-baseline justify-between">
          <h2 className={`${display} text-lg font-black`}>{t('mealsTitle')}</h2>
          <span className={`text-xs font-bold ${skin.muted}`}>{t('itemsCount', { n: mealItems.length })}</span>
        </div>
        <div className="grid gap-3 md:grid-cols-2">{mealItems.map((item) => mealCard(item))}</div>
      </section>
    ) : null;

  const itemsBlock = (
    <div className="space-y-6">
      {offersStrip}
      {mealsBlock}
      {groups ? (
        groups.map(({ section, list }, index) => (
          <section key={section.id} className="space-y-3">
            <div className={template.numbered ? 'text-center' : 'flex items-end justify-between gap-3 border-b-2 border-[var(--menu-border)] pb-2'}>
              {template.numbered ? (
                <>
                  <h2 className={`${display} text-3xl font-bold`} style={{ color: brand }}>
                    {ordinalAr(index)} · {sectionName(section)}
                  </h2>
                  <span aria-hidden className="mx-auto mt-2 block h-px w-16" style={{ backgroundColor: 'var(--menu-accent)' }} />
                </>
              ) : (
                <>
                  <h2 className={`${display} text-xl font-black sm:text-2xl`}>{sectionName(section)}</h2>
                  <span className={`text-xs font-bold ${skin.muted}`}>{t('itemsCount', { n: list.length })}</span>
                </>
              )}
            </div>
            <div className={gridClass}>{list.map((item) => renderCard(item))}</div>
          </section>
        ))
      ) : (
        <>
          <div className="flex items-center justify-between">
            <h2 className={`${display} flex items-center gap-2 text-base font-black sm:text-lg`}>
              {activeTitle}
              {category === 'offers' && offerFilter ? (
                <button
                  type="button"
                  onClick={() => setOfferFilter(null)}
                  className={`rounded-full border border-[var(--menu-border)] px-2 py-0.5 text-[11px] font-bold ${skin.muted}`}
                  data-testid="clear-offer-filter"
                >
                  {t('allOffers')} ✕
                </button>
              ) : null}
            </h2>
            <span className="rounded-lg bg-[var(--menu-soft)] px-2.5 py-1 text-xs font-bold">{t('itemsCount', { n: shownItems.length })}</span>
          </div>
          {shownItems.length > 0 ? (
            category === 'meals' ? (
              <div className="grid gap-3 md:grid-cols-2">{shownItems.map((item) => mealCard(item))}</div>
            ) : (
              <div className={gridClass}>{shownItems.map((item) => (item.kind === 'meal' ? mealCard(item) : renderCard(item)))}</div>
            )
          ) : null}
        </>
      )}
      {shownItems.length === 0 && search ? (
        <div className={`border border-[var(--menu-border)] bg-[var(--menu-card)] py-12 text-center ${radius}`}>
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
  );

  return (
    <div className={template.framed ? 'p-3 sm:p-6' : ''}>
      <div className={template.framed ? 'border bg-[var(--menu-card)] sm:p-2' : ''} style={template.framed ? { borderColor: brand } : undefined}>
      <div className={template.framed ? 'border border-[var(--menu-border)]' : ''}>
      {hero}
      {nav}

      <div
        id="menu-items"
        className={`mx-auto w-full scroll-mt-16 px-4 pt-6 sm:px-8 ${template.card === 'list' ? 'max-w-5xl' : 'max-w-6xl'} ${ordersEnabled && count > 0 ? 'pb-28' : 'pb-4'}`}
      >
        {template.nav === 'sidebar' ? (
          <div className="grid items-start gap-6 lg:grid-cols-[16rem_1fr]">
            {sidebar}
            {itemsBlock}
          </div>
        ) : (
          itemsBlock
        )}
      </div>
      </div>
      </div>

      {ordersEnabled && cartTrimmed && count === 0 ? (
        <div className="fixed inset-x-0 bottom-0 z-30 p-3">
          <p
            role="status"
            className="mx-auto flex max-w-md items-center justify-between gap-3 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-900 shadow-lg"
          >
            <span>{t('soldOutRemoved')}</span>
            <button type="button" onClick={() => setCartTrimmed(false)} aria-label={t('close')} className="shrink-0">
              <X className="h-4 w-4" />
            </button>
          </p>
        </div>
      ) : null}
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
                  {priceTag(sheet, 'shrink-0 text-base font-black')}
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
                <div key={group.id} data-testid="sheet-group">
                  <div className="mb-2 flex items-center justify-between">
                    <p className="text-sm font-black">{groupName(group)}</p>
                    <span
                      className={`rounded px-2 py-0.5 text-[11px] font-bold ${group.is_required ? '' : skin.muted}`}
                      style={group.is_required ? { backgroundColor: brandSoft, color: brand } : undefined}
                    >
                      {pickLabel(group)}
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
                            data-testid="sheet-option"
                            onClick={() => toggleOption(group, option.id)}
                            className={`rounded-xl border p-2.5 text-center transition ${active ? 'font-black' : `font-bold ${skin.chip}`}`}
                            style={active ? { borderColor: brand, backgroundColor: brandSoft } : undefined}
                          >
                            <span className="block text-sm">{optionName(option)}</span>
                            <span dir="ltr" className="mt-0.5 block text-[11px]" style={{ color: brand }}>
                              {group.sets_price
                                ? money(dealAt(sheet, option.price_delta)?.price ?? option.price_delta)
                                : option.price_delta
                                  ? `+${money(option.price_delta)}`
                                  : t('noExtra')}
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
                            data-testid="sheet-option"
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
                  <span>{editingKey ? t('saveChoices') : t('addToCart')}</span>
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
    </div>
  );
}
