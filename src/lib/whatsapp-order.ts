import { formatMoney } from './format';
import { socialLink } from './socials';
import type { Order } from './types';

/**
 * The order as a WhatsApp message to the shop. The guest's own WhatsApp opens on
 * the shop's chat with this text written in, and the guest taps send: a copy of
 * an order that already reached the shop on TapTik, not a way of placing it.
 *
 * WhatsApp shows plain text only, so the layout is bold lines (*…*), line breaks
 * and a few emoji. The same summary draws the preview bubble on the order page.
 */

export type WhatsAppOrders = 'off' | 'takeaway' | 'all';

export interface WaLine {
  qty: number;
  name: string;
  detail: string | null;
  amount: string;
}

export interface WaTotal {
  label: string;
  amount: string;
  strong?: boolean;
}

export interface WaOrder {
  title: string;
  number: string;
  lines: WaLine[];
  totals: WaTotal[];
  place: string[];
  note: string | null;
  link: string;
}

/** Lines kept in a message: a longer order ends with "and N more", so the link stays short enough to open. */
const MAX_LINES = 30;

/** Whether this order offers the button: delivery and pickup, or every order when the shop asked for it. */
export function waOffered(setting: WhatsAppOrders | undefined, mode: Order['mode']): boolean {
  if (setting === 'all') return true;
  if (setting === 'takeaway') return mode === 'delivery' || mode === 'pickup';
  return false;
}

/**
 * The shop's chat link: the orders number if set, else the WhatsApp from its
 * contact links, else the owner's own WhatsApp from the shop's details.
 */
export function waChatLink(orderNumber: string, contactNumber: string, country: string | null | undefined, ownerNumber = ''): string | null {
  return socialLink('whatsapp', orderNumber, country) ?? socialLink('whatsapp', contactNumber, country) ?? socialLink('whatsapp', ownerNumber, country);
}

export function buildWaOrder(order: Order, input: { shopName: string; link: string; currency: string }): WaOrder {
  const money = (value: number) => formatMoney(value, input.currency, 'ar');
  const all = order.items.map<WaLine>((item) => ({
    qty: item.qty,
    name: item.name_ar,
    detail: [item.components, (item.options ?? []).map((option) => option.option_name).join('، ')].filter(Boolean).join(' · ') || null,
    amount: item.is_gift ? 'هدية' : money(item.unit_price * item.qty),
  }));
  const lines = all.length > MAX_LINES ? [...all.slice(0, MAX_LINES - 1), { qty: 0, name: `و${all.length - MAX_LINES + 1} صنف تاني`, detail: null, amount: '' }] : all;

  const subtotal = order.items.reduce((sum, item) => sum + item.unit_price * item.qty, 0);
  const totals: WaTotal[] = [{ label: 'المجموع الفرعي', amount: money(subtotal) }];
  if (order.order_discount) totals.push({ label: 'خصم', amount: `-${money(order.order_discount)}` });
  if (order.reward_discount && order.reward_status !== 'released') totals.push({ label: `مكافأة: ${order.reward_title ?? ''}`.trim(), amount: `-${money(order.reward_discount)}` });
  if (!order.charges_included && order.service_amount > 0) totals.push({ label: `خدمة ${order.service_rate}%`, amount: money(order.service_amount) });
  if (!order.charges_included && order.tax_amount > 0) totals.push({ label: `ضريبة ${order.tax_rate}%`, amount: money(order.tax_amount) });
  if (order.mode === 'delivery' && (order.delivery_fee > 0 || order.delivery_waived)) totals.push({ label: 'التوصيل', amount: order.delivery_fee > 0 ? money(order.delivery_fee) : 'مجاني' });
  totals.push({ label: 'الإجمالي', amount: money(order.total), strong: true });

  const place: string[] = [];
  if (order.mode === 'delivery') {
    place.push('🛵 دليفري');
    if (order.delivery_address) place.push(`📍 ${order.delivery_address}`);
  } else if (order.mode === 'pickup') {
    place.push('🛍️ استلام من الفرع');
  } else {
    place.push(`🍽️ ${order.table_label ? `ترابيزة ${order.table_label}` : 'في المحل'}`);
  }
  if (order.branch_name) place.push(`🏪 ${order.branch_name}`);
  if (order.customer_name) place.push(`👤 ${order.customer_name}`);

  return {
    title: `طلب جديد من ${input.shopName}`,
    number: `#${order.order_number}`,
    lines,
    totals,
    place,
    note: order.note?.trim() || null,
    link: input.link,
  };
}

/** The message itself, in WhatsApp's own formatting. */
export function waText(order: WaOrder): string {
  const out: string[] = [`*${order.title}* 🧾`, `رقم الطلب: *${order.number}*`, ''];
  for (const line of order.lines) {
    out.push(line.qty ? `${line.qty}× ${line.name} — ${line.amount}` : line.name);
    if (line.detail) out.push(`   ${line.detail}`);
  }
  out.push('────────────');
  for (const total of order.totals) out.push(total.strong ? `*${total.label}: ${total.amount}*` : `${total.label}: ${total.amount}`);
  out.push('', ...order.place);
  if (order.note) out.push(`📝 ${order.note}`);
  out.push('', `متابعة الطلب: ${order.link}`);
  return out.join('\n');
}

/** wa.me with the message written in. */
export function waSendLink(chat: string, order: WaOrder): string {
  return `${chat}?text=${encodeURIComponent(waText(order))}`;
}
