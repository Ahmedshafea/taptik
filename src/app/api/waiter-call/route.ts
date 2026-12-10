import { NextResponse } from 'next/server';
import { createWaiterCall, getAppSettings, getPublicMenu } from '@/lib/repo';
import { hit, RATE_MESSAGE_AR } from '@/lib/rate-limit';
import { clientIp } from '@/lib/security';
import { hasFeature } from '@/lib/billing/entitlements';

/** Plain form POST so the waiter button works without any client JavaScript. */
export async function POST(request: Request) {
  const form = await request.formData();
  const ip = clientIp(request.headers);
  const slugForLimit = String(form.get('slug') ?? '').slice(0, 80);
  const limit = await hit('waiter', `${ip}|${slugForLimit}`, { windowMs: 60_000, max: 4, dayMax: 40 });
  if (!limit.ok) {
    return new NextResponse(RATE_MESSAGE_AR, {
      status: 429,
      headers: { 'content-type': 'text/plain; charset=utf-8', 'retry-after': String(limit.retryAfter) },
    });
  }
  const slug = String(form.get('slug') ?? '');
  const table = String(form.get('table') ?? '').trim().slice(0, 20) || null;
  const back = String(form.get('back') ?? '');
  // 'bill': the guests ask for the bill; it needs a table, and works even with the waiter button off
  const kind = form.get('kind') === 'bill' ? 'bill' : 'waiter';

  const menu = await getPublicMenu(slug);
  if (menu && (await hasFeature(menu.merchant.id, 'orders'))) {
    if (kind === 'bill') {
      if (table) await createWaiterCall(menu.merchant.id, menu.branch.id, table, 'bill');
    } else if ((await getAppSettings(menu.merchant.id)).menu.waiterCall) {
      // a shop that turned the waiter button off doesn't receive calls from an old link either
      await createWaiterCall(menu.merchant.id, menu.branch.id, table);
    }
  }

  const target = back.startsWith('/m/') ? back : `/m/${encodeURIComponent(slug)}`;
  return NextResponse.redirect(new URL(`${target}${target.includes('?') ? '&' : '?'}${kind}=1`, request.url), 303);
}
