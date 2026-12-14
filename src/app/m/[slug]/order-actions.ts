'use server';

import { redirect } from 'next/navigation';
import { menuOpenState } from '@/lib/hours';
import {
  findOpenOrderForGuest,
  getAppSettings,
  getPublicMenu,
  joinProgram,
  normalizePhone,
  placeGuestOrder,
  RepoError,
  setOrderLoyaltyCard,
  tooManyOpenOrders,
  type GuestOrderResult,
} from '@/lib/repo';
import { isValidPhone } from '@/lib/phone';
import type { OrderMode } from '@/lib/types';
import { EXISTING_CARD } from '@/lib/order-card';
import { limitPublic } from '@/lib/guard';
import { tableKeyValid } from '@/lib/table-link';
import { getEntitlement } from '@/lib/billing/entitlements';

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
  // the switch in menu settings is enforced here too, not only by hiding the button
  const menuSettings = (await getAppSettings(menu.merchant.id)).menu;
  if (!menuSettings.ordersEnabled) return { error: 'orders.ordersOff' };
  // outside the shop's opening hours (when it set them) no order goes to the kitchen
  if (menuOpenState(menuSettings, menu.merchant.timezone)?.open === false) return { error: 'orders.closedNow' };
  // ordering is a paid extra: a menu-only plan shows the menu and takes no orders
  const plan = await getEntitlement(menu.merchant.id);
  if (!plan.features.includes('orders')) return { error: 'orders.ordersOff' };

  let lines: Line[] = [];
  try {
    const parsed = JSON.parse(String(formData.get('lines') ?? '[]')) as Line[];
    lines = Array.isArray(parsed)
      ? parsed
          .filter((line) => line && typeof line.item_id === 'string' && Number(line.qty) > 0)
          .map((line) => ({
            item_id: line.item_id,
            qty: Math.min(50, Math.max(1, Math.round(Number(line.qty)))),
            option_ids: Array.isArray(line.option_ids) ? line.option_ids.filter((id) => typeof id === 'string').slice(0, 12) : [],
          }))
      : [];
  } catch {
    return { error: 'orders.cartEmpty' };
  }
  if (lines.length === 0) return { error: 'orders.cartEmpty' };

  const rawMode = String(formData.get('mode') ?? 'dine_in');
  const mode: OrderMode = rawMode === 'pickup' || rawMode === 'delivery' ? rawMode : 'dine_in';
  const table = String(formData.get('table_label') ?? '').trim();
  const name = String(formData.get('customer_name') ?? '').trim().replace(/\s+/g, ' ').slice(0, 80);
  const phone = String(formData.get('customer_phone') ?? '').trim().slice(0, 30);
  // the address comes in parts so the driver gets the same order of details every time
  const part = (key: string, max: number) => String(formData.get(key) ?? '').trim().replace(/\s+/g, ' ').slice(0, max);
  const area = part('delivery_area', 80);
  const street = part('delivery_street', 160);
  const floor = part('delivery_floor', 60);
  const landmark = part('delivery_landmark', 120);
  const address = [area, street, floor, landmark].filter(Boolean).join(' - ').slice(0, 300);
  const note = String(formData.get('note') ?? '').trim().slice(0, 500);
  // The guest ticked "make me a loyalty card": the same name and phone make the card.
  const wantsCard = formData.get('loyalty') === 'on' && Boolean(menu.loyalty_slug) && plan.features.includes('loyalty');

  if (mode === 'dine_in' && !table) return { error: 'orders.tableRequired' };
  if (mode === 'delivery' || wantsCard) {
    if (name.length < 2) return { error: 'orders.nameRequired' };
    if (!isValidPhone(menu.merchant.country, normalizePhone(phone))) return { error: 'orders.phoneRequired' };
  }
  if (mode === 'pickup' && name.length < 2) return { error: 'orders.nameRequired' };
  if (mode === 'delivery' && (area.length < 2 || street.length < 3 || floor.length < 1)) return { error: 'orders.addressRequired' };

  // The browser this cart came from, so the same guest ordering again is recognised.
  // It is a random id the menu keeps in localStorage, never a fingerprint.
  const device = String(formData.get('device_id') ?? '').trim();
  const deviceId = /^[A-Za-z0-9_-]{8,64}$/.test(device) ? device : null;
  // only a table QR's signed key lets this order join the order already open at that table
  const tableVerified = mode === 'dine_in' && (await tableKeyValid(menu.branch.id, table, String(formData.get('table_key') ?? '')));
  const who = {
    mode,
    tableVerified,
    table: mode === 'dine_in' ? table : null,
    phone: phone ? normalizePhone(phone) : null,
    device: deviceId,
    name: name || null,
    address: mode === 'delivery' ? address : null,
  };

  // Adding to an order the kitchen has not started is not another open order, so the
  // limit only applies when this send really would open one.
  const openOrder = await findOpenOrderForGuest(menu.merchant.id, menu.branch.id, who);
  if (!openOrder && (await tooManyOpenOrders(menu.merchant.id, menu.branch.id, { table: who.table, phone: who.phone })))
    return { error: 'orders.tooManyOpen' };

  let created: GuestOrderResult;
  try {
    created = await placeGuestOrder(menu.merchant.id, {
      branch_id: menu.branch.id,
      mode,
      table_label: mode === 'dine_in' ? table : null,
      table_verified: tableVerified,
      customer_name: name || null,
      customer_phone: phone || null,
      note: note || null,
      delivery_address: mode === 'delivery' ? address : null,
      delivery_zone: mode === 'delivery' ? area : null,
      device_id: deviceId,
      items: lines,
      // a loyalty reward from the card saved on this phone (checked again on the server)
      reward:
        String(formData.get('reward_card') ?? '') && String(formData.get('reward_ref') ?? '')
          ? { cardCode: String(formData.get('reward_card')).slice(0, 80), ref: String(formData.get('reward_ref')).slice(0, 64) }
          : null,
    });
  } catch (error) {
    if (error instanceof RepoError) return { error: error.code === 'orders.empty' ? 'orders.cartEmpty' : error.code };
    throw error;
  }

  // The order is placed whatever happens here. A number already on file gets no
  // card link (anyone can type a phone number); the cashier finds that card.
  if (wantsCard && menu.loyalty_slug) {
    try {
      const card = await joinProgram({ slug: menu.loyalty_slug, fullName: name, phone, marketingOptIn: false });
      if (card.cardCode) await setOrderLoyaltyCard(menu.merchant.id, created.id, card.cardCode);
    } catch (error) {
      if (error instanceof RepoError && error.code === 'join.verify_required') {
        await setOrderLoyaltyCard(menu.merchant.id, created.id, EXISTING_CARD);
      } else if (!(error instanceof RepoError)) {
        console.error('[order] loyalty card from order failed', error);
      }
    }
  }

  // The tracking page says which of the three things just happened: the items were
  // added to the order already open, this is a new order while another is cooking,
  // or an ordinary new order.
  const notice = created.merged ? 'added=1' : created.other_in_progress ? 'split=1' : '';
  redirect(`/m/${encodeURIComponent(slug)}/order/${created.tracking_token}${notice ? `?${notice}` : ''}`);
}
