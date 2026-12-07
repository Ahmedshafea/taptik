'use server';

import { redirect } from 'next/navigation';
import { createOrder, getPublicMenu, RepoError } from '@/lib/repo';
import { limitPublic } from '@/lib/guard';

export type OrderState = { error?: string | null };

type Line = { item_id: string; qty: number; option_ids?: string[] };

/**
 * Public: a guest at the table sends the cart. The menu slug decides the shop and
 * the branch, prices come from the database, and nothing is paid online.
 */
export async function placeOrderAction(_prev: OrderState, formData: FormData): Promise<OrderState> {
  const slug = String(formData.get('slug') ?? '');
  const allowed = await limitPublic('order', { windowMs: 60_000, max: 6, dayMax: 80 }, slug);
  if (!allowed.ok) return { error: allowed.message };
  const menu = await getPublicMenu(slug);
  if (!menu) return { error: 'orders.branchMissing' };

  let lines: Line[] = [];
  try {
    const parsed = JSON.parse(String(formData.get('lines') ?? '[]')) as Line[];
    lines = Array.isArray(parsed)
      ? parsed
          .filter((line) => line && typeof line.item_id === 'string' && Number(line.qty) > 0)
          .map((line) => ({
            item_id: line.item_id,
            qty: Math.min(50, Math.round(Number(line.qty))),
            option_ids: Array.isArray(line.option_ids) ? line.option_ids.filter((id) => typeof id === 'string').slice(0, 12) : [],
          }))
      : [];
  } catch {
    return { error: 'orders.empty' };
  }
  if (lines.length === 0) return { error: 'orders.empty' };

  const mode = String(formData.get('mode') ?? 'dine_in') === 'pickup' ? 'pickup' : 'dine_in';
  const table = String(formData.get('table_label') ?? '').trim();
  const name = String(formData.get('customer_name') ?? '').trim();
  const phone = String(formData.get('customer_phone') ?? '').trim();
  const note = String(formData.get('note') ?? '').trim();

  if (mode === 'dine_in' && !table) return { error: 'orders.tableRequired' };

  let created: { id: string; order_number: number; tracking_token: string };
  try {
    created = await createOrder(menu.merchant.id, {
      branch_id: menu.branch.id,
      mode,
      table_label: mode === 'dine_in' ? table : null,
      customer_name: name || null,
      customer_phone: phone || null,
      note: note || null,
      items: lines,
    });
  } catch (error) {
    if (error instanceof RepoError) return { error: error.code };
    throw error;
  }

  redirect(`/m/${encodeURIComponent(slug)}/order/${created.tracking_token}`);
}
