'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requireRole } from '@/lib/auth';
import {
  addAddonOption,
  createAddonGroup,
  deleteAddonGroup,
  deleteAddonOption,
  saveAddonGroup,
  setAddonLinks,
  setAddonOptionAvailable,
  updateAddonGroup,
  updateAddonOption,
} from '@/lib/repo';

const digits = (value: string) => value.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(',', '.');
const text = (formData: FormData, name: string, max: number) => String(formData.get(name) ?? '').trim().replace(/\s+/g, ' ').slice(0, max);

function price(formData: FormData): number {
  const value = Number(digits(String(formData.get('price') ?? '0')));
  return Number.isFinite(value) && value >= 0 ? Math.min(100000, Math.round(value * 100) / 100) : 0;
}

/**
 * The pick rule as the owner chooses it: one only, or several with an optional
 * upper limit; and whether the guest must pick (at least one, or a set number).
 */
function pickRule(formData: FormData): { min_pick: number; max_pick: number | null } {
  const mode = String(formData.get('mode') ?? 'multi');
  const required = String(formData.get('required') ?? '') !== '';
  if (mode === 'single') return { min_pick: required ? 1 : 0, max_pick: 1 };
  const max = Number(digits(String(formData.get('max') ?? '')));
  const min = Number(digits(String(formData.get('min') ?? '')));
  const maxPick = Number.isFinite(max) && max > 0 ? Math.floor(max) : null;
  const minPick = required ? Math.max(1, Number.isFinite(min) && min > 0 ? Math.floor(min) : 1) : 0;
  return { min_pick: maxPick ? Math.min(minPick, maxPick) : minPick, max_pick: maxPick };
}

function done(anchor = ''): never {
  revalidatePath('/menu/addons');
  revalidatePath('/menu');
  redirect(`/menu/addons?saved=1&at=${Date.now()}${anchor ? `#${anchor}` : ''}`);
}

export async function createAddonGroupAction(formData: FormData): Promise<void> {
  const { merchant } = await requireRole(['owner', 'manager']);
  const name = text(formData, 'name', 40);
  if (!name) redirect('/menu/addons?error=name');
  const kind = String(formData.get('kind') ?? '') === 'variants' ? ('variants' as const) : ('addons' as const);
  const id = await createAddonGroup(merchant.id, { name_ar: name, name_en: text(formData, 'name_en', 40) || null, ...pickRule(formData), kind });
  // the first add-ons can be typed right away, one per line: "طحينة 5"
  const lines = String(formData.get('options') ?? '').split(/\r?\n/).map((line) => line.trim()).filter(Boolean).slice(0, 40);
  for (const line of lines) {
    const match = /^(.*?)[\s:=+-]*([0-9٠-٩]+(?:[.,][0-9٠-٩]+)?)?\s*$/.exec(line);
    const optionName = (match?.[1] ?? line).trim().slice(0, 40);
    const optionPrice = match?.[2] ? Number(digits(match[2])) : 0;
    // sizes and types are priced on each item, not here
    if (optionName) await addAddonOption(merchant.id, id, { name_ar: optionName, name_en: null, price_delta: kind === 'variants' || !Number.isFinite(optionPrice) ? 0 : optionPrice });
  }
  done(`group-${id}`);
}

export async function updateAddonGroupAction(formData: FormData): Promise<void> {
  const { merchant } = await requireRole(['owner', 'manager']);
  const groupId = String(formData.get('groupId') ?? '');
  const name = text(formData, 'name', 40);
  if (groupId && name) await updateAddonGroup(merchant.id, groupId, { name_ar: name, name_en: text(formData, 'name_en', 40) || null, ...pickRule(formData) });
  done(`group-${groupId}`);
}

export async function deleteAddonGroupAction(formData: FormData): Promise<void> {
  const { merchant } = await requireRole(['owner', 'manager']);
  const groupId = String(formData.get('groupId') ?? '');
  if (groupId) await deleteAddonGroup(merchant.id, groupId);
  done();
}

export async function addAddonOptionAction(formData: FormData): Promise<void> {
  const { merchant } = await requireRole(['owner', 'manager']);
  const groupId = String(formData.get('groupId') ?? '');
  const name = text(formData, 'name', 40);
  if (groupId && name) await addAddonOption(merchant.id, groupId, { name_ar: name, name_en: text(formData, 'name_en', 40) || null, price_delta: price(formData) });
  done(`group-${groupId}`);
}

export async function updateAddonOptionAction(formData: FormData): Promise<void> {
  const { merchant } = await requireRole(['owner', 'manager']);
  const optionId = String(formData.get('optionId') ?? '');
  const name = text(formData, 'name', 40);
  if (optionId && name) await updateAddonOption(merchant.id, optionId, { name_ar: name, name_en: text(formData, 'name_en', 40) || null, price_delta: price(formData) });
  done(`group-${String(formData.get('groupId') ?? '')}`);
}

export async function toggleAddonOptionAction(formData: FormData): Promise<void> {
  const { merchant } = await requireRole(['owner', 'manager']);
  const optionId = String(formData.get('optionId') ?? '');
  if (optionId) await setAddonOptionAvailable(merchant.id, optionId, String(formData.get('available') ?? '') === '1');
  done(`group-${String(formData.get('groupId') ?? '')}`);
}

export async function deleteAddonOptionAction(formData: FormData): Promise<void> {
  const { merchant } = await requireRole(['owner', 'manager']);
  const optionId = String(formData.get('optionId') ?? '');
  if (optionId) await deleteAddonOption(merchant.id, optionId);
  done(`group-${String(formData.get('groupId') ?? '')}`);
}

export async function saveAddonLinksAction(formData: FormData): Promise<void> {
  const { merchant } = await requireRole(['owner', 'manager']);
  const groupId = String(formData.get('groupId') ?? '');
  const ids = (name: string) => [...new Set(formData.getAll(name).map(String).filter((value) => /^[A-Za-z0-9-]{1,64}$/.test(value)))].slice(0, 500);
  if (groupId) await setAddonLinks(merchant.id, groupId, ids('item_ids'), ids('section_ids'));
  done(`group-${groupId}`);
}

/** The group editor: the group, its rule and all its choices, saved at once. */
export async function saveAddonGroupAction(formData: FormData): Promise<void> {
  const { merchant } = await requireRole(['owner', 'manager']);
  const name = text(formData, 'name', 40);
  const groupId = String(formData.get('groupId') ?? '') || null;
  if (!name) redirect(`/menu/addons?error=name${groupId ? `&edit=${groupId}` : ''}`);
  const kind = String(formData.get('kind') ?? '') === 'variants' ? ('variants' as const) : ('addons' as const);
  const ids = formData.getAll('opt_id').map(String);
  const names = formData.getAll('opt_name').map(String);
  const prices = formData.getAll('opt_price').map(String);
  const on = formData.getAll('opt_on').map(String);
  const defaults = formData.getAll('opt_default').map(String);
  const options = names
    .map((raw, index) => {
      const value = Number(digits(prices[index] ?? ''));
      return {
        id: /^[A-Za-z0-9-]{1,64}$/.test(ids[index] ?? '') ? ids[index]! : '',
        name_ar: raw.trim().replace(/\s+/g, ' ').slice(0, 40),
        price_delta: Number.isFinite(value) && value > 0 ? Math.min(100000, Math.round(value * 100) / 100) : 0,
        is_available: on[index] !== '0',
        is_default: defaults[index] === '1',
      };
    })
    .filter((option) => option.name_ar)
    .slice(0, 60);
  const id = await saveAddonGroup(merchant.id, { id: groupId, kind, name_ar: name, ...pickRule(formData), options });
  done(`group-${id}`);
}
