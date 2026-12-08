'use server';

import { revalidatePath } from 'next/cache';
import { requireRole } from '@/lib/auth';
import { RepoError, updateMenuAppearance, updateMerchant } from '@/lib/repo';
import { isBrandColor, normaliseHex } from '@/lib/brand';
import { isValidPhone } from '@/lib/phone';

export type SettingsState = { ok?: boolean; error?: string | null };

/** One save for the whole settings page: merchant details and menu look together. */
export async function saveSettingsAction(_prev: SettingsState, formData: FormData): Promise<SettingsState> {
  const merchantResult = await updateMerchantAction(_prev, formData);
  if (merchantResult.error) return merchantResult;
  const appearanceResult = await updateAppearanceAction(_prev, formData);
  if (appearanceResult.error) return appearanceResult;
  return { ok: true };
}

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
  revalidatePath('/settings');
  revalidatePath('/menu');
  return { ok: true };
}
