'use server';

import { isMenuIcon } from '@/lib/menu-icons';
import { revalidatePath } from 'next/cache';
import { requireRole } from '@/lib/auth';
import { saveLogo } from '@/lib/uploads';
import {
  createMenuItem,
  createMenuSection,
  deleteMenuItem,
  deleteMenuSection,
  moveMenuItem,
  moveMenuSection,
  reorderMenuItems,
  RepoError,
  setMenuItemAvailability,
  setMenuItemImage,
  updateMenuItem,
  updateMenuSection, setItemAddonGroups, setItemVariantPrices } from '@/lib/repo';

export type MenuState = { ok?: boolean; error?: string | null; id?: string };

const str = (formData: FormData, key: string) => String(formData.get(key) ?? '').trim();

function intOf(value: string): number | null {
  if (!value) return null;
  const normalised = value.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
  const number = Number(normalised);
  if (!Number.isFinite(number) || number < 0) return null;
  return Math.round(number);
}

function priceOf(value: string): number | null {
  if (!value) return 0;
  const normalised = value.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
  const number = Number(normalised);
  if (!Number.isFinite(number) || number < 0) return null;
  return Math.round(number * 100) / 100;
}

export async function addSectionAction(_prev: MenuState, formData: FormData): Promise<MenuState> {
  const { staff } = await requireRole(['owner', 'manager']);
  const nameAr = str(formData, 'name_ar');
  const nameEn = str(formData, 'name_en');
  if (!nameAr) return { error: 'menu.sectionNameRequired' };

  await createMenuSection(staff.merchant_id, { name_ar: nameAr, name_en: nameEn || null, icon: isMenuIcon(str(formData, 'icon')) ? str(formData, 'icon') : null });
  revalidatePath('/menu');
  revalidatePath('/menu/items');
  return { ok: true };
}

export async function renameSectionAction(_prev: MenuState, formData: FormData): Promise<MenuState> {
  const { staff } = await requireRole(['owner', 'manager']);
  const id = str(formData, 'id');
  const nameAr = str(formData, 'name_ar');
  const nameEn = str(formData, 'name_en');
  if (!id) return { error: 'menu.sectionMissing' };
  if (!nameAr) return { error: 'menu.sectionNameRequired' };

  await updateMenuSection(staff.merchant_id, id, {
    name_ar: nameAr,
    name_en: nameEn || null,
    icon: isMenuIcon(str(formData, 'icon')) ? str(formData, 'icon') : null,
  });
  revalidatePath('/menu');
  revalidatePath('/menu/items');
  return { ok: true };
}

export async function deleteSectionAction(formData: FormData): Promise<void> {
  const { staff } = await requireRole(['owner', 'manager']);
  const id = str(formData, 'id');
  if (!id) return;
  await deleteMenuSection(staff.merchant_id, id);
  revalidatePath('/menu');
  revalidatePath('/menu/items');
}

export async function moveSectionAction(formData: FormData): Promise<void> {
  const { staff } = await requireRole(['owner', 'manager']);
  const id = str(formData, 'id');
  const direction = str(formData, 'direction') === 'up' ? 'up' : 'down';
  if (!id) return;
  await moveMenuSection(staff.merchant_id, id, direction);
  revalidatePath('/menu');
  revalidatePath('/menu/items');
}

/** Adds a new item, or edits one when the form carries an id. */
export async function saveItemAction(_prev: MenuState, formData: FormData): Promise<MenuState> {
  const { staff } = await requireRole(['owner', 'manager']);
  const id = str(formData, 'id');
  const sectionId = str(formData, 'section_id');
  const nameAr = str(formData, 'name_ar');
  const nameEn = str(formData, 'name_en');
  const descriptionAr = str(formData, 'description_ar');
  const descriptionEn = str(formData, 'description_en');
  const price = priceOf(str(formData, 'price'));
  const available = String(formData.get('is_available') ?? '') !== '';
  const badgeRaw = str(formData, 'badge');
  const badge: 'new' | 'featured' | null = badgeRaw === 'new' || badgeRaw === 'featured' ? badgeRaw : null;

  if (!nameAr) return { error: 'menu.itemNameAr' };
  if (price === null) return { error: 'menu.priceInvalid' };
  if (!id && !sectionId) return { error: 'menu.sectionMissing' };

  const input = {
    name_ar: nameAr,
    name_en: nameEn || null,
    description_ar: descriptionAr || null,
    description_en: descriptionEn || null,
    price,
    is_available: available,
    badge,
    prep_minutes: intOf(str(formData, 'prep_minutes')),
    calories: intOf(str(formData, 'calories')),
    icon: isMenuIcon(str(formData, 'icon')) ? str(formData, 'icon') : null,
  };

  let itemId = id;
  try {
    if (id) {
      await updateMenuItem(staff.merchant_id, id, input);
    } else {
      itemId = await createMenuItem(staff.merchant_id, { ...input, section_id: sectionId });
    }
  } catch (error) {
    if (error instanceof RepoError) return { error: error.code };
    throw error;
  }

  if (id && !itemId) itemId = id;

  // the add-on groups ticked on the item's screen (only when the screen showed them)
  if (itemId && formData.has('addons_shown')) {
    const groupIds = [...new Set(formData.getAll('addon_ids').map(String).filter((value) => /^[A-Za-z0-9-]{1,64}$/.test(value)))].slice(0, 50);
    await setItemAddonGroups(staff.merchant_id, itemId, groupIds);
    // sizes and types: this item's price for each choice ("variant_price:<option id>"); blank = not offered
    const prices: { option_id: string; price: number }[] = [];
    for (const [key, raw] of formData.entries()) {
      if (!key.startsWith('variant_price:')) continue;
      const optionId = key.slice('variant_price:'.length);
      const text = String(raw).replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(',', '.').trim();
      const value = Number(text);
      if (/^[A-Za-z0-9-]{1,64}$/.test(optionId) && text !== '' && Number.isFinite(value) && value >= 0) prices.push({ option_id: optionId, price: Math.min(100000, value) });
    }
    await setItemVariantPrices(staff.merchant_id, itemId, prices.slice(0, 100));
  }

  // The image is optional on every save: a new upload replaces it, no upload
  // keeps the old one, and "remove photo" clears it.
  const file = formData.get('image');
  const removeImage = String(formData.get('remove_image') ?? '') !== '';
  if (itemId && removeImage && !(file instanceof File && file.size > 0)) {
    await setMenuItemImage(staff.merchant_id, itemId, null);
  }
  if (itemId && file instanceof File && file.size > 0) {
    try {
      const url = await saveLogo(file, 'menu');
      await setMenuItemImage(staff.merchant_id, itemId, url);
    } catch (error) {
      const code = (error as Error).message;
      if (code === 'logo_type' || code === 'logo_too_large') {
        revalidatePath('/menu');
        revalidatePath('/menu/items');
        return { ok: true, id: itemId, error: `menu.${code === 'logo_type' ? 'imageType' : 'imageTooLarge'}` };
      }
      throw error;
    }
  }

  revalidatePath('/menu');
  revalidatePath('/menu/items');
  if (itemId) revalidatePath(`/menu/items/${itemId}`);
  return { ok: true, id: itemId };
}

export async function toggleItemAction(formData: FormData): Promise<void> {
  const { staff } = await requireRole(['owner', 'manager']);
  const id = str(formData, 'id');
  const available = str(formData, 'available') === 'true';
  if (!id) return;
  await setMenuItemAvailability(staff.merchant_id, id, available);
  revalidatePath('/menu');
  revalidatePath('/menu/items');
}

export async function deleteItemAction(formData: FormData): Promise<void> {
  const { staff } = await requireRole(['owner', 'manager']);
  const id = str(formData, 'id');
  if (!id) return;
  await deleteMenuItem(staff.merchant_id, id);
  revalidatePath('/menu');
  revalidatePath('/menu/items');
  revalidatePath('/menu/meals');
}

export async function moveItemAction(formData: FormData): Promise<void> {
  const { staff } = await requireRole(['owner', 'manager']);
  const id = str(formData, 'id');
  const direction = str(formData, 'direction') === 'up' ? 'up' : 'down';
  if (!id) return;
  await moveMenuItem(staff.merchant_id, id, direction);
  revalidatePath('/menu');
  revalidatePath('/menu/items');
}

/** Drag-and-drop order from the items board: the ids in their new order. */
export async function reorderItemsAction(sectionId: string, orderedIds: string[]): Promise<void> {
  const { staff } = await requireRole(['owner', 'manager']);
  if (!sectionId || !Array.isArray(orderedIds) || orderedIds.length === 0) return;
  await reorderMenuItems(staff.merchant_id, sectionId, orderedIds.map(String));
  revalidatePath('/menu/items');
  revalidatePath('/menu');
}
