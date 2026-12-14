'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { ChevronLeft, ChevronRight, Download, ReceiptText, X } from 'lucide-react';

/**
 * The guest's own orders, remembered on this phone with no account: the order page
 * saves its tracking token, and the menu shows a «your order» bar while one is under
 * way and a «my orders» list to open an order again or download its receipt.
 */

// the same key whether the address came percent-encoded or not (Arabic slugs)
const keyFor = (slug: string) => {
  let clean = slug;
  try {
    clean = decodeURIComponent(slug);
  } catch {
    // keep it as it is
  }
  return `my-orders:${clean.normalize('NFC')}`;
};
const KEEP_DAYS = 30;
const MAX_KEPT = 20;
/** a finished order keeps its bar this long, so the guest sees it arrived */
const FINISHED_BAR_MS = 2 * 3600 * 1000;

type Saved = { t: string; at: number };

function readSaved(slug: string): Saved[] {
  try {
    const raw = JSON.parse(window.localStorage.getItem(keyFor(slug)) ?? '[]') as unknown;
    if (!Array.isArray(raw)) return [];
    const oldest = Date.now() - KEEP_DAYS * 86_400_000;
    return raw
      .filter((entry): entry is Saved => typeof entry?.t === 'string' && /^[a-f0-9]{32}$/.test(entry.t) && Number(entry.at) > oldest)
      .slice(0, MAX_KEPT);
  } catch {
    return [];
  }
}

function writeSaved(slug: string, list: Saved[]) {
  try {
    window.localStorage.setItem(keyFor(slug), JSON.stringify(list.slice(0, MAX_KEPT)));
  } catch {
    // private mode or storage full: the guest still has the order page itself
  }
}

/** On the order page: remember this order on the phone. */
export function RememberOrder({ slug, token }: { slug: string; token: string }) {
  useEffect(() => {
    const list = readSaved(slug);
    if (list.some((entry) => entry.t === token)) return;
    writeSaved(slug, [{ t: token, at: Date.now() }, ...list]);
  }, [slug, token]);
  return null;
}

interface Summary {
  token: string;
  order_number: number;
  status: string;
  mode: string;
  total: number;
  currency: string;
  created_at: string;
}

const finished = (status: string) => status === 'served' || status === 'cancelled';

/** On the menu: the «your order» bar and «my orders». Nothing shows until the phone has an order. */
export function MyOrders({ slug, brand, onBrand }: { slug: string; brand: string; onBrand: string }) {
  const t = useTranslations('publicMenu');
  const tOrders = useTranslations('orders');
  const locale = useLocale();
  const [orders, setOrders] = useState<Summary[]>([]);
  const [open, setOpen] = useState(false);

  const load = useCallback(async () => {
    const saved = readSaved(slug);
    if (saved.length === 0) return;
    try {
      const response = await fetch('/api/my-orders', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ slug, tokens: saved.map((entry) => entry.t) }),
        cache: 'no-store',
      });
      if (!response.ok) return;
      const { orders: found } = (await response.json()) as { orders: Summary[] };
      setOrders(found);
      // forget orders the shop no longer has
      const known = new Set(found.map((order) => order.token));
      if (known.size < saved.length) writeSaved(slug, saved.filter((entry) => known.has(entry.t)));
    } catch {
      // offline: try again on the next round
    }
  }, [slug]);

  useEffect(() => {
    void load();
    // while an order is under way its status keeps moving
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') void load();
    }, 20_000);
    const onShow = () => document.visibilityState === 'visible' && void load();
    document.addEventListener('visibilitychange', onShow);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onShow);
    };
  }, [load]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  if (orders.length === 0) return null;

  const statusLabel = (order: Summary) =>
    order.mode === 'delivery' && order.status === 'ready'
      ? tOrders('status.outForDelivery')
      : order.mode === 'delivery' && order.status === 'served'
        ? tOrders('status.delivered')
        : tOrders(`status.${['new', 'preparing', 'ready', 'served', 'cancelled'].includes(order.status) ? order.status : 'new'}` as never);
  const money = (order: Summary) =>
    new Intl.NumberFormat(locale === 'en' ? 'en' : 'ar-EG-u-nu-latn', { style: 'currency', currency: order.currency, maximumFractionDigits: 2 }).format(order.total);
  const when = (order: Summary) =>
    new Intl.DateTimeFormat(locale === 'en' ? 'en' : 'ar-EG-u-nu-latn', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }).format(new Date(order.created_at));
  const orderHref = (order: Summary) => `/m/${encodeURIComponent(slug)}/order/${order.token}`;

  const live = orders.filter((order) => !finished(order.status) || Date.now() - new Date(order.created_at).getTime() < FINISHED_BAR_MS);
  const current = live.find((order) => !finished(order.status)) ?? null;
  const Arrow = locale === 'en' ? ChevronRight : ChevronLeft;

  return (
    <>
      <div className="mx-auto w-full max-w-3xl px-3 pt-3" data-testid="my-orders">
        {current ? (
          <div className="flex items-center gap-2 rounded-2xl p-2 shadow-sm" style={{ backgroundColor: brand, color: onBrand }} data-testid="my-order-bar">
            <Link href={orderHref(current)} className="flex min-w-0 flex-1 items-center gap-2 rounded-xl px-2 py-1.5">
              <span className="relative grid h-8 w-8 shrink-0 place-items-center rounded-full bg-white/20">
                <ReceiptText className="h-4 w-4" />
                <span className="absolute -end-0.5 -top-0.5 h-2.5 w-2.5 animate-pulse rounded-full bg-amber-300" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-xs opacity-80">{t('myOrderBar', { n: current.order_number })}</span>
                <span className="block truncate text-sm font-bold" data-testid="my-order-status">{statusLabel(current)}</span>
              </span>
              <span className="flex shrink-0 items-center gap-0.5 text-xs font-semibold">
                {t('myOrderTrack')}
                <Arrow className="h-4 w-4" />
              </span>
            </Link>
            <button type="button" onClick={() => setOpen(true)} className="shrink-0 rounded-xl bg-white/15 px-3 py-2 text-xs font-semibold" data-testid="my-orders-open">
              {t('myOrders')}
            </button>
          </div>
        ) : (
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => setOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-full border bg-white/80 px-3 py-1.5 text-xs font-semibold text-slate-800 shadow-sm backdrop-blur"
              data-testid="my-orders-open"
            >
              <ReceiptText className="h-3.5 w-3.5" />
              {t('myOrders')} ({orders.length})
            </button>
          </div>
        )}
      </div>

      {open ? (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center" onClick={() => setOpen(false)} role="presentation">
          <div
            role="dialog"
            aria-modal="true"
            aria-label={t('myOrders')}
            className="max-h-[85vh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-white p-4 text-slate-900 shadow-xl sm:rounded-3xl"
            onClick={(event) => event.stopPropagation()}
            data-testid="my-orders-sheet"
          >
            <div className="mb-1 flex items-center justify-between">
              <p className="text-base font-bold">{t('myOrders')}</p>
              <button type="button" onClick={() => setOpen(false)} aria-label={t('close')} className="grid h-8 w-8 place-items-center rounded-full hover:bg-slate-100">
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mb-3 text-xs text-slate-500">{t('myOrdersHint')}</p>
            <ul className="space-y-2">
              {orders.map((order) => (
                <li key={order.token} className="rounded-2xl border p-3" data-testid="my-orders-row">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-bold">{t('orderNumber', { n: order.order_number })}</p>
                      <p className="num text-xs text-slate-500">
                        {when(order)} · {money(order)}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${order.status === 'cancelled' ? 'bg-rose-50 text-rose-700' : finished(order.status) ? 'bg-slate-100 text-slate-600' : 'bg-emerald-50 text-emerald-800'}`}
                    >
                      {statusLabel(order)}
                    </span>
                  </div>
                  <div className="mt-2.5 flex gap-2">
                    <Link
                      href={orderHref(order)}
                      className="flex-1 rounded-xl px-3 py-2 text-center text-xs font-bold"
                      style={{ backgroundColor: brand, color: onBrand }}
                      data-testid="my-orders-view"
                    >
                      {t('myOrderOpen')}
                    </Link>
                    <a
                      href={`${orderHref(order)}/receipt?auto=1`}
                      className="inline-flex items-center justify-center gap-1 rounded-xl border px-3 py-2 text-xs font-bold"
                      data-testid="my-orders-receipt"
                    >
                      <Download className="h-3.5 w-3.5" />
                      {t('myOrderReceipt')}
                    </a>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </div>
      ) : null}
    </>
  );
}
