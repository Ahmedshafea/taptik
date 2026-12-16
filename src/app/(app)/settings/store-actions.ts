'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requireRole } from '@/lib/auth';
import { getAppSettings, isMenuSlugFree, RepoError, listBranches, saveAppSettings, saveBranchTables, setBranchMenuSlug, setMerchantLogo, setMerchantTheme } from '@/lib/repo';
import { cleanMenuSlug, isMenuSlug } from '@/lib/slug';
import { isMenuTemplateId } from '@/lib/menu-templates';
import { MAX_COVER_BYTES, releaseMedia, saveLogo } from '@/lib/uploads';
import { isThemeId } from '@/lib/themes';
import { cleanFocus, cleanZones, flag } from '@/lib/app-settings';
import { cleanRate } from '@/lib/charges';

/** One click on a theme card applies it to the dashboard and the customer menu. */
export async function setThemeAction(formData: FormData): Promise<void> {
  const { merchant } = await requireRole(['owner']);
  const theme = String(formData.get('theme') ?? '');
  if (isThemeId(theme)) await setMerchantTheme(merchant.id, theme);
  revalidatePath('/', 'layout');
  redirect('/settings/theme?saved=1');
}

function clockOrEmpty(value: FormDataEntryValue | null): string {
  const text = String(value ?? '').trim();
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(text) ? text : '';
}

/** Minutes, 0-180; a single value becomes a range of one, and max is never below min. */
function prepRange(formData: FormData): { prepMin: number; prepMax: number } {
  const clean = (name: string) => Math.max(0, Math.min(180, Math.round(Number(formData.get(name) ?? 0) || 0)));
  const min = clean('prepMin');
  const max = clean('prepMax');
  if (!min && !max) return { prepMin: 0, prepMax: 0 };
  const low = min || max;
  return { prepMin: low, prepMax: Math.max(low, max) };
}

/** The menu page's details: welcome, hours, prep time, the offer and how prices show. */
export async function saveMenuSettingsAction(formData: FormData): Promise<void> {
  const { merchant } = await requireRole(['owner']);
  const current = await getAppSettings(merchant.id);
  const currencyDisplay = String(formData.get('currencyDisplay') ?? 'symbol') === 'code' ? 'code' : 'symbol';
  await saveAppSettings(merchant.id, {
    ...current,
    menu: {
      // ordering, delivery and charges are saved from the orders settings page
      ...current.menu,
      welcome: String(formData.get('welcome') ?? '').trim().slice(0, 200),
      currencyDisplay,
      showCalories: flag(formData, 'showCalories'),
      showPrepTime: flag(formData, 'showPrepTime'),
      ...prepRange(formData),
      opensAt: clockOrEmpty(formData.get('opensAt')),
      closesAt: clockOrEmpty(formData.get('closesAt')),
      weekHours: formData.get('weekHoursOn')
        ? Array.from({ length: 7 }, (_, day) => ({
            closed: formData.get(`wh_closed_${day}`) !== null,
            opensAt: clockOrEmpty(formData.get(`wh_open_${day}`)),
            closesAt: clockOrEmpty(formData.get(`wh_close_${day}`)),
          }))
        : null,
      socials: {
        instagram: socialText(formData, 'instagram'),
        facebook: socialText(formData, 'facebook'),
        tiktok: socialText(formData, 'tiktok'),
        whatsapp: socialText(formData, 'whatsapp'),
      },
    },
  });
  revalidatePath('/', 'layout');
  redirect('/menu/details?saved=1');
}

/**
 * How guests order: ordering on or off, calling the waiter, delivery and its
 * fee, and VAT and service; plus how the cashier screen numbers and prints.
 * Both forms live on the orders settings page and each saves only its part.
 */
export async function saveOrderSettingsAction(formData: FormData): Promise<void> {
  const { merchant } = await requireRole(['owner']);
  const current = await getAppSettings(merchant.id);
  await saveAppSettings(merchant.id, {
    ...current,
    menu: {
      ...current.menu,
      ordersEnabled: flag(formData, 'ordersEnabled'),
      waiterCall: flag(formData, 'waiterCall'),
      deliveryEnabled: flag(formData, 'deliveryEnabled'),
      deliveryFee: Math.max(0, Math.min(100000, Number(String(formData.get('deliveryFee') ?? '0').replace(',', '.')) || 0)),
      deliveryMin: Math.max(0, Math.min(1000000, Number(String(formData.get('deliveryMin') ?? '0').replace(',', '.')) || 0)),
      deliveryArea: String(formData.get('deliveryArea') ?? '').trim().replace(/\s+/g, ' ').slice(0, 160),
      deliveryZones: formData.get('zones_shown')
        ? cleanZones(
            formData.getAll('zone_name').map((name, index) => ({
              name: String(name),
              fee: Number(arabicDigits(String(formData.getAll('zone_fee')[index] ?? '0')).replace(',', '.')) || 0,
            }))
          )
        : current.menu.deliveryZones,
      taxRate: cleanRate(formData.get('taxRate')),
      serviceRate: cleanRate(formData.get('serviceRate')),
      chargesIncluded: String(formData.get('chargesIncluded') ?? '') === 'included',
      offersOnBill: String(formData.get('offersOn') ?? '') === 'bill',
      // the checkbox sends nothing when off: the hidden marker says the form had it
      rewardsAtOrder: formData.has('rewardsAtOrderShown') ? formData.get('rewardsAtOrder') === 'on' : current.menu.rewardsAtOrder,
      whatsappOrders: (['off', 'takeaway', 'all'] as const).find((value) => value === formData.get('whatsappOrders')) ?? current.menu.whatsappOrders,
      whatsappNumber: formData.has('whatsappNumber')
        ? arabicDigits(String(formData.get('whatsappNumber') ?? '')).replace(/[^\d+\s-]/g, '').trim().slice(0, 24)
        : current.menu.whatsappNumber,
    },
  });
  revalidatePath('/', 'layout');
  redirect('/orders/settings?saved=1');
}

/**
 * The booking rules: how long a slot and a turn last, how many guests fit, how
 * far ahead guests may book, and whether the shop confirms each request itself.
 */
export async function saveBookingSettingsAction(formData: FormData): Promise<void> {
  const { merchant } = await requireRole(['owner']);
  const current = await getAppSettings(merchant.id);
  const num = (name: string, min: number, max: number, fallback: number) => {
    const value = Math.round(Number(String(formData.get(name) ?? '').replace(',', '.')));
    return Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : fallback;
  };
  const slotMinutes = num('slotMinutes', 10, 120, current.bookings.slotMinutes);
  // a turn shorter than a slot would let two parties share one seating
  const turnMinutes = Math.max(slotMinutes, num('turnMinutes', 15, 240, current.bookings.turnMinutes));
  await saveAppSettings(merchant.id, {
    ...current,
    bookings: {
      enabled: flag(formData, 'bookingEnabled'),
      slotMinutes,
      turnMinutes,
      capacity: num('capacity', 1, 2000, current.bookings.capacity),
      partyMax: num('partyMax', 1, 50, current.bookings.partyMax),
      daysAhead: num('daysAhead', 0, 60, current.bookings.daysAhead),
      leadMinutes: num('leadMinutes', 0, 240, current.bookings.leadMinutes),
      confirmMode: String(formData.get('confirmMode') ?? 'auto') === 'manual' ? 'manual' : 'auto',
    },
  });
  revalidatePath('/', 'layout');
  redirect('/bookings/settings?saved=1');
}

export async function saveCashierSettingsAction(formData: FormData): Promise<void> {
  const { merchant } = await requireRole(['owner']);
  const current = await getAppSettings(merchant.id);
  const numbering = String(formData.get('numbering') ?? 'continuous') === 'daily' ? 'daily' : 'continuous';
  const printingRaw = String(formData.get('printing') ?? 'none');
  const printing = printingRaw === '80mm' || printingRaw === '58mm' ? printingRaw : 'none';
  const currencyDisplay = String(formData.get('currencyDisplay') ?? 'symbol') === 'code' ? 'code' : 'symbol';
  await saveAppSettings(merchant.id, {
    ...current,
    cashier: {
      sound: flag(formData, 'sound'),
      autoAccept: flag(formData, 'autoAccept'),
      numbering,
      printing,
      currencyDisplay,
    },
  });
  revalidatePath('/', 'layout');
  redirect('/orders/settings?saved=1#cashier');
}

export async function saveTablesAction(formData: FormData): Promise<void> {
  const { merchant } = await requireRole(['owner']);
  const branchId = String(formData.get('branchId') ?? '');
  const raw = String(formData.get('tables') ?? '');
  const labels = raw
    .split(/[,\n،]/)
    .map((label) => label.trim())
    .filter(Boolean)
    .slice(0, 60);
  if (branchId) {
    try {
      await saveBranchTables(merchant.id, branchId, labels);
    } catch (error) {
      if (error instanceof RepoError && error.code === 'plan_table_limit') redirect('/menu/qr?tablesError=limit#tables');
      throw error;
    }
  }
  revalidatePath('/', 'layout');
  redirect('/menu/qr?saved=1#tables');
}

/** Owner picks an English menu link for a branch, e.g. /m/saber-cafe. */
export async function saveMenuSlugAction(formData: FormData): Promise<void> {
  const { merchant } = await requireRole(['owner']);
  const branchId = String(formData.get('branchId') ?? '');
  const slug = cleanMenuSlug(String(formData.get('slug') ?? ''));
  const branch = (await listBranches(merchant.id)).find((entry) => entry.id === branchId);
  if (!branch) redirect('/menu/qr');
  if (!isMenuSlug(slug)) redirect('/menu/qr?slugError=invalid#menu-link');
  if (slug !== branch.menu_slug) {
    if (!(await isMenuSlugFree(slug, branchId, merchant.id))) redirect('/menu/qr?slugError=taken#menu-link');
    await setBranchMenuSlug(merchant.id, branchId, slug);
  }
  revalidatePath('/', 'layout');
  redirect('/menu/qr?saved=1#menu-link');
}

/** One click on a template card makes it the shop's public menu design. */
export async function setMenuTemplateAction(formData: FormData): Promise<void> {
  const { merchant } = await requireRole(['owner']);
  const id = String(formData.get('template') ?? '');
  if (isMenuTemplateId(id)) {
    const current = await getAppSettings(merchant.id);
    await saveAppSettings(merchant.id, { ...current, menu: { ...current.menu, template: id } });
  }
  revalidatePath('/', 'layout');
  redirect('/menu/design?saved=1#templates');
}

/** Header picture for the menu: upload a new one, or remove it. */
export async function saveCoverAction(formData: FormData): Promise<void> {
  const { merchant } = await requireRole(['owner']);
  const current = await getAppSettings(merchant.id);
  const file = formData.get('cover');
  let coverUrl = current.menu.coverUrl;
  if (String(formData.get('remove') ?? '') === '1') {
    coverUrl = '';
  } else if (file instanceof File && file.size > 0) {
    try {
      coverUrl = await saveLogo(file, 'cover', MAX_COVER_BYTES);
    } catch (error) {
      const code = (error as Error).message;
      if (code === 'logo_type' || code === 'logo_too_large') redirect(`/menu/design?coverError=${code === 'logo_type' ? 'type' : 'size'}#cover`);
      throw error;
    }
  }
  // a new photo starts centred: the old focus point belonged to the old photo
  const fresh = coverUrl !== current.menu.coverUrl;
  await saveAppSettings(merchant.id, {
    ...current,
    menu: { ...current.menu, coverUrl, ...(fresh ? { coverFocusX: 50, coverFocusY: 50, coverFit: 'crop' as const } : {}) },
  });
  if (current.menu.coverUrl && current.menu.coverUrl !== coverUrl) await releaseMedia(current.menu.coverUrl);
  revalidatePath('/', 'layout');
  redirect('/menu/design?saved=1#cover');
}

/** How the cover sits in the header: the point that stays in view, or the whole photo. */
export async function saveCoverLookAction(formData: FormData): Promise<void> {
  const { merchant } = await requireRole(['owner']);
  const current = await getAppSettings(merchant.id);
  await saveAppSettings(merchant.id, {
    ...current,
    menu: {
      ...current.menu,
      coverFocusX: cleanFocus(formData.get('focus_x')),
      coverFocusY: cleanFocus(formData.get('focus_y')),
      coverFit: formData.get('fit') === 'full' ? 'full' : 'crop',
    },
  });
  revalidatePath('/', 'layout');
  redirect('/menu/design?saved=1#cover');
}

/** The shop's logo, shown on the menu, the loyalty card and the join page: upload or remove. */
export async function saveShopLogoAction(formData: FormData): Promise<void> {
  const { merchant } = await requireRole(['owner']);
  const old = merchant.logo_url;
  const file = formData.get('logo');
  if (String(formData.get('remove') ?? '') === '1') {
    await setMerchantLogo(merchant.id, null);
    if (old) await releaseMedia(old);
  } else if (file instanceof File && file.size > 0) {
    let url: string;
    try {
      url = await saveLogo(file, 'logo');
    } catch (error) {
      const code = (error as Error).message;
      if (code === 'logo_type' || code === 'logo_too_large') redirect(`/menu/design?logoError=${code === 'logo_type' ? 'type' : 'size'}#logo`);
      throw error;
    }
    await setMerchantLogo(merchant.id, url);
    if (old) await releaseMedia(old);
  }
  revalidatePath('/', 'layout');
  redirect('/menu/design?saved=1#logo');
}

/** ٢٥ → 25: fees typed with Arabic digits count too. */
function arabicDigits(value: string): string {
  return value.replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit))).replace(/[۰-۹]/g, (digit) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)));
}

function socialText(formData: FormData, key: string): string {
  return String(formData.get(`social_${key}`) ?? '').trim().replace(/\s+/g, '').slice(0, 200);
}
