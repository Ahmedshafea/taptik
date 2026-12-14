import { requirePlatformAdmin } from '@/lib/auth';
import { listShopUsage, USAGE_KINDS } from '@/lib/shop-usage';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const cell = (value: unknown) => {
  const text = value === null || value === undefined ? '' : String(value);
  // a leading = + - @ would run as a formula in Excel
  const safe = /^[=+\-@]/.test(text) ? `'${text}` : text;
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

/** The shops table as a CSV file Excel opens (UTF-8 with a BOM, so Arabic reads right). */
export async function GET() {
  await requirePlatformAdmin();
  const shops = await listShopUsage();
  const header = [
    'shop', 'slug', 'owner', 'plan', 'status', 'trial_ends', 'created',
    ...USAGE_KINDS.flatMap((kind) => [`${kind}_used`, `${kind}_limit`]),
    'loyalty_cards', 'orders_30d', 'orders_prev_30d', 'sales_30d', 'sales_prev_30d', 'currency', 'last_order',
  ];
  const lines = shops.map((shop) =>
    [
      shop.name, shop.slug, shop.owner_email, shop.plan_id, shop.status, shop.trial_ends_at, shop.created_at,
      ...USAGE_KINDS.flatMap((kind) => [shop.used[kind], shop.limits[kind] ?? '']),
      shop.cards, shop.orders30, shop.ordersPrev30, shop.sales30, shop.salesPrev30, shop.currency, shop.lastOrderAt,
    ].map(cell).join(',')
  );
  const body = `﻿${[header.join(','), ...lines].join('\r\n')}\r\n`;
  return new Response(body, {
    headers: {
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': `attachment; filename="taptik-shops-${new Date().toISOString().slice(0, 10)}.csv"`,
      'cache-control': 'no-store',
    },
  });
}
