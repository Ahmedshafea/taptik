'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requireRole } from '@/lib/auth';
import {
  RepoError,
  addMealChoiceGroup,
  addMealChoiceOption,
  addMealComponent,
  createMeal,
  deleteOption,
  deleteOptionGroup,
  removeMealComponent,
  setMealPrice,
} from '@/lib/repo';

const digits = (value: string) => value.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(',', '.');
const text = (formData: FormData, name: string, max: number) => String(formData.get(name) ?? '').trim().replace(/\s+/g, ' ').slice(0, max);
const money = (formData: FormData, name: string) => {
  const value = Number(digits(String(formData.get(name) ?? '0')));
  return Number.isFinite(value) && value >= 0 ? Math.min(100000, Math.round(value * 100) / 100) : -1;
};

function back(code: string, anchor = ''): never {
  revalidatePath('/menu/meals');
  revalidatePath('/menu');
  redirect(`/menu/meals?${code}&at=${Date.now()}${anchor ? `#${anchor}` : ''}`);
}

async function guard<T>(work: () => Promise<T>, anchor: string): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof RepoError) back(`error=${encodeURIComponent(error.code)}`, anchor);
    throw error;
  }
}

export async function createMealAction(formData: FormData): Promise<void> {
  const { merchant } = await requireRole(['owner', 'manager']);
  const name = text(formData, 'name', 60);
  const sectionId = String(formData.get('section_id') ?? '');
  const price = money(formData, 'price');
  if (!name) back('error=name', 'new-meal');
  if (!(price > 0)) back('error=price', 'new-meal');
  const id = await guard(
    () => createMeal(merchant.id, { section_id: sectionId, name_ar: name, name_en: text(formData, 'name_en', 60) || null, description_ar: text(formData, 'description', 200) || null, price }),
    'new-meal'
  );
  // the fixed items ticked on the form
  const picked = [...new Set(formData.getAll('item_ids').map(String))].slice(0, 20);
  for (const itemId of picked) await guard(() => addMealComponent(merchant.id, id, itemId, 1), `meal-${id}`);
  back('saved=1', `meal-${id}`);
}

export async function setMealPriceAction(formData: FormData): Promise<void> {
  const { merchant } = await requireRole(['owner', 'manager']);
  const mealId = String(formData.get('mealId') ?? '');
  const price = money(formData, 'price');
  if (!(price > 0)) back('error=price', `meal-${mealId}`);
  await guard(() => setMealPrice(merchant.id, mealId, price), `meal-${mealId}`);
  back('saved=1', `meal-${mealId}`);
}

export async function addComponentAction(formData: FormData): Promise<void> {
  const { merchant } = await requireRole(['owner', 'manager']);
  const mealId = String(formData.get('mealId') ?? '');
  const itemId = String(formData.get('item_id') ?? '');
  const qty = Number(digits(String(formData.get('qty') ?? '1'))) || 1;
  if (mealId && itemId) await guard(() => addMealComponent(merchant.id, mealId, itemId, qty), `meal-${mealId}`);
  back('saved=1', `meal-${mealId}`);
}

export async function removeComponentAction(formData: FormData): Promise<void> {
  const { merchant } = await requireRole(['owner', 'manager']);
  const id = String(formData.get('componentId') ?? '');
  if (id) await removeMealComponent(merchant.id, id);
  back('saved=1', `meal-${String(formData.get('mealId') ?? '')}`);
}

export async function addChoiceGroupAction(formData: FormData): Promise<void> {
  const { merchant } = await requireRole(['owner', 'manager']);
  const mealId = String(formData.get('mealId') ?? '');
  const name = text(formData, 'name', 40);
  if (!name) back('error=choiceName', `meal-${mealId}`);
  await guard(() => addMealChoiceGroup(merchant.id, mealId, name, String(formData.get('required') ?? '') !== ''), `meal-${mealId}`);
  back('saved=1', `meal-${mealId}`);
}

export async function addChoiceOptionAction(formData: FormData): Promise<void> {
  const { merchant } = await requireRole(['owner', 'manager']);
  const mealId = String(formData.get('mealId') ?? '');
  const groupId = String(formData.get('groupId') ?? '');
  const itemId = String(formData.get('item_id') ?? '') || null;
  const extra = money(formData, 'price');
  await guard(
    () => addMealChoiceOption(merchant.id, mealId, groupId, { item_id: itemId, name: text(formData, 'name', 40) || null, price_delta: extra > 0 ? extra : 0 }),
    `meal-${mealId}`
  );
  back('saved=1', `meal-${mealId}`);
}

export async function removeChoiceGroupAction(formData: FormData): Promise<void> {
  const { merchant } = await requireRole(['owner', 'manager']);
  const groupId = String(formData.get('groupId') ?? '');
  if (groupId) await deleteOptionGroup(merchant.id, groupId);
  back('saved=1', `meal-${String(formData.get('mealId') ?? '')}`);
}

export async function removeChoiceOptionAction(formData: FormData): Promise<void> {
  const { merchant } = await requireRole(['owner', 'manager']);
  const optionId = String(formData.get('optionId') ?? '');
  if (optionId) await deleteOption(merchant.id, optionId);
  back('saved=1', `meal-${String(formData.get('mealId') ?? '')}`);
}
