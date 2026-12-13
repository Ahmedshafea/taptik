'use server';

import { revalidatePath } from 'next/cache';
import { requireRole } from '@/lib/auth';
import { getAppSettings, RepoError, saveAppSettings, updateMenuAppearance, updateMerchant } from '@/lib/repo';
import { redirect } from 'next/navigation';
import { isBrandColor, normaliseHex } from '@/lib/brand';
import { isValidPhone } from '@/lib/phone';

export type SettingsState = { ok?: boolean; error?: string | null };

export async function updateMerchantAction(_prev: SettingsState, formData: FormData): Promise<SettingsState> {
  const { merchant } = await requireRole(['owner']);

  const name = String(formData.get('name') ?? '').trim();
  const country = String(formData.get('country') ?? '').trim();
  const currency = String(formData.get('currency') ?? '').trim();
  const timezone = String(formData.get('timezone') ?? '').trim();
  const phone = String(formData.get('phone') ?? '').trim();

  if (!name) return { error: 'errors.name_required' };
  if (!phone) return { error: 'errors.phone_required' };
  if (!isValidPhone(country || merchant.country, phone)) return { error: 'errors.phone_invalid' };

  try {
    await updateMerchant(merchant.id, {
      name,
      country: country || merchant.country,
      currency: currency || merchant.currency,
      timezone: timezone || merchant.timezone,
      phone,
    });
  } catch (error) {
    if (error instanceof RepoError) return { error: `errors.${error.code}` };
    throw error;
  }

  // the name guests see when they read the menu in English
  if (formData.has('name_en')) {
    const settings = await getAppSettings(merchant.id);
    settings.menu = { ...settings.menu, nameEn: String(formData.get('name_en') ?? '').trim().replace(/\s+/g, ' ').slice(0, 80) };
    await saveAppSettings(merchant.id, settings);
  }

  revalidatePath('/', 'layout');
  return { ok: true };
}

export async function updateAppearanceAction(_prev: SettingsState, formData: FormData): Promise<SettingsState> {
  const { merchant } = await requireRole(['owner']);

  const theme = String(formData.get('menu_theme') ?? 'dark') === 'light' ? 'light' : 'dark';
  const useLogo = String(formData.get('use_logo_color') ?? '') !== '';
  const raw = useLogo ? '' : String(formData.get('brand_color_hex') ?? '').trim() || String(formData.get('brand_color') ?? '').trim();
  const color = raw ? normaliseHex(raw) : null;
  if (color && !isBrandColor(color)) return { error: 'settings.brandColorInvalid' };

  await updateMenuAppearance(merchant.id, { menu_theme: theme, brand_color: color });
  revalidatePath('/', 'layout');
  return { ok: true };
}

/** Settings → emails: the daily digest by email or not, and the hour it comes. */
export async function saveEmailSettingsAction(formData: FormData): Promise<void> {
  const { merchant } = await requireRole(['owner']);
  const settings = await getAppSettings(merchant.id);
  const hour = Math.floor(Number(formData.get('digest_hour')));
  settings.email = {
    digestEnabled: formData.get('digest_enabled') === 'on',
    digestHour: Number.isFinite(hour) && hour >= 0 && hour <= 23 ? hour : settings.email.digestHour,
  };
  await saveAppSettings(merchant.id, settings);
  revalidatePath('/settings/emails');
  redirect('/settings/emails?saved=1');
}
