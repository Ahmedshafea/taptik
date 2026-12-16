import { describe, expect, it } from 'vitest';
import { buildWaOrder, waChatLink, waOffered, waSendLink, waText } from '@/lib/whatsapp-order';
import type { Order } from '@/lib/types';

const order = {
  id: 'o1', merchant_id: 'm', branch_id: 'b', branch_name: 'فرع الملز', order_number: 1045, mode: 'delivery',
  table_label: null, customer_name: 'سارة', customer_phone: null, note: 'من غير بصل', delivery_address: 'شارع 9، المعادي',
  delivery_fee: 15, order_discount: 0, service_amount: 0, tax_amount: 4.35, service_rate: 0, tax_rate: 14, charges_included: false,
  paid_at: null, payment_method: null, loyalty_card_code: null, status: 'new', total: 48.35, created_at: '', updated_at: '',
  items: [
    { id: 'i1', order_id: 'o1', item_id: 'x', name_ar: 'بيتزا مارغريتا', name_en: null, unit_price: 12, qty: 2, options: [{ group_name: 'الحجم', option_name: 'كبير', price_delta: 0 }] },
    { id: 'i2', order_id: 'o1', item_id: 'y', name_ar: 'خبز الثوم', name_en: null, unit_price: 5, qty: 1 },
  ],
} as unknown as Order;

describe('whatsapp order message', () => {
  it('offers the button by mode', () => {
    expect(waOffered('takeaway', 'delivery')).toBe(true);
    expect(waOffered('takeaway', 'pickup')).toBe(true);
    expect(waOffered('takeaway', 'dine_in')).toBe(false);
    expect(waOffered('all', 'dine_in')).toBe(true);
    expect(waOffered('off', 'delivery')).toBe(false);
  });

  it('uses the orders number first, then the contact WhatsApp', () => {
    expect(waChatLink('01012345678', '01099999999', 'EG')).toBe('https://wa.me/201012345678');
    expect(waChatLink('', '01099999999', 'EG')).toBe('https://wa.me/201099999999');
    expect(waChatLink('', '', 'EG', '01055555555')).toBe('https://wa.me/201055555555');
    expect(waChatLink('', '', 'EG')).toBeNull();
  });

  it('writes the order the way WhatsApp shows it', () => {
    const text = waText(buildWaOrder(order, { shopName: 'قهوة صابر', link: 'https://taptikapp.com/m/x/order/t', currency: 'EGP' }));
    expect(text).toContain('*طلب جديد من قهوة صابر*');
    expect(text).toContain('رقم الطلب: *#1045*');
    expect(text).toContain('2× بيتزا مارغريتا — 24');
    expect(text).toContain('   كبير');
    expect(text).toContain('ضريبة 14%');
    expect(text).toContain('التوصيل: 15');
    expect(text).toMatch(/\*الإجمالي: 48\.35/);
    expect(text).toContain('📍 شارع 9، المعادي');
    expect(text).toContain('📝 من غير بصل');
    expect(text.trim().endsWith('https://taptikapp.com/m/x/order/t')).toBe(true);
  });

  it('puts the message in the link, encoded', () => {
    const link = waSendLink('https://wa.me/201012345678', buildWaOrder(order, { shopName: 'X', link: 'L', currency: 'EGP' }));
    expect(link.startsWith('https://wa.me/201012345678?text=')).toBe(true);
    expect(decodeURIComponent(link.split('?text=')[1])).toContain('خبز الثوم');
  });
});
