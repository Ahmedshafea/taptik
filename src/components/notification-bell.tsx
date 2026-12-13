'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Bell, BellRing, Bike, Receipt, Utensils } from 'lucide-react';
import { Elapsed } from '@/components/elapsed';
import { resolveWaiterAction } from '@/app/(app)/orders/actions';

type Call = { id: string; table_label: string | null; created_at: string; branch_name: string; branch_id: string; kind: 'waiter' | 'bill' };
type Brief = { id: string; order_number: number; mode: string; table_label: string | null; created_at: string; total: number };
type Feed = { calls: Call[]; orders: Brief[]; count: number; more: number };

export type BellLabels = {
  title: string;
  open: string;
  empty: string;
  calls: string;
  newOrders: string;
  all: string;
  more: string;
  done: string;
  openBill: string;
  waiterTable: string;
  billRequest: string;
  orderNumber: string;
  table: string;
  pickup: string;
  delivery: string;
  time: { now: string; minutes: string; late: string; hours: string; days: string };
};

const fill = (text: string, values: Record<string, string | number>) =>
  Object.entries(values).reduce((out, [key, value]) => out.replace(`{${key}}`, String(value)), text);

/**
 * The bell: what needs someone now. Waiter and bill calls with a "done", and
 * the orders nobody started, each a tap away. It checks again every 15 seconds.
 */
export function NotificationBell({ initialCount, labels }: { initialCount: number; labels: BellLabels }) {
  const [open, setOpen] = useState(false);
  const [feed, setFeed] = useState<Feed | null>(null);
  const [count, setCount] = useState(initialCount);
  const box = useRef<HTMLDivElement | null>(null);

  const load = useCallback(async () => {
    try {
      const response = await fetch('/api/notifications', { cache: 'no-store' });
      if (!response.ok || !response.headers.get('content-type')?.includes('json')) return;
      const data = (await response.json()) as Feed;
      setFeed(data);
      setCount(data.count);
    } catch {
      // offline for a moment: keep what is shown
    }
  }, []);

  useEffect(() => {
    const id = setInterval(() => {
      if (document.visibilityState === 'visible') void load();
    }, 15000);
    return () => clearInterval(id);
  }, [load]);

  useEffect(() => {
    if (!open) return;
    void load();
    const onDown = (event: PointerEvent) => {
      if (box.current && !box.current.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && setOpen(false);
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, load]);

  const where = (order: Brief) =>
    order.mode === 'pickup' ? labels.pickup : order.mode === 'delivery' ? labels.delivery : fill(labels.table, { n: order.table_label ?? '' });
  const ModeIcon = (mode: string) => (mode === 'pickup' ? Receipt : mode === 'delivery' ? Bike : Utensils);

  return (
    <div ref={box} className="relative">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-label={labels.open}
        aria-expanded={open}
        aria-haspopup="dialog"
        data-testid="bell"
        className="relative grid h-9 w-9 place-items-center rounded-full border border-border hover:bg-muted"
      >
        <Bell className="h-4 w-4" />
        {count > 0 ? (
          <span
            className="num absolute -end-1 -top-1 grid h-4 min-w-4 place-items-center rounded-full bg-destructive px-1 text-[10px] font-bold text-destructive-foreground"
            data-testid="bell-count"
          >
            {count}
          </span>
        ) : null}
      </button>

      {open ? (
        <div
          role="dialog"
          aria-label={labels.title}
          data-testid="bell-panel"
          className="z-40 overflow-hidden rounded-2xl border border-border bg-popover text-popover-foreground shadow-xl max-sm:fixed max-sm:inset-x-3 max-sm:top-16 sm:absolute sm:end-0 sm:mt-2 sm:w-80 md:end-auto md:start-0"
        >
          <p className="border-b border-border/60 px-4 py-3 text-sm font-bold">{labels.title}</p>
          <div className="max-h-[65vh] overflow-y-auto">
            {!feed ? (
              <p className="px-4 py-6 text-center text-xs text-muted-foreground">…</p>
            ) : feed.calls.length === 0 && feed.orders.length === 0 ? (
              <p className="px-4 py-6 text-center text-sm text-muted-foreground" data-testid="bell-empty">
                {labels.empty}
              </p>
            ) : (
              <>
                {feed.calls.length > 0 ? (
                  <section className="border-b border-border/60 py-1">
                    <p className="px-4 pb-1 pt-2 text-[11px] font-semibold text-muted-foreground">{labels.calls}</p>
                    {feed.calls.map((call) => (
                      <div key={call.id} className="flex items-center gap-2 px-4 py-2" data-testid="bell-call">
                        <BellRing className="h-4 w-4 shrink-0 text-amber-600" />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-semibold">
                            {call.kind === 'bill' && call.table_label
                              ? fill(labels.billRequest, { label: call.table_label })
                              : call.table_label
                                ? fill(labels.waiterTable, { label: call.table_label })
                                : call.branch_name}
                          </p>
                          <Elapsed since={call.created_at} warnAfter={3} labels={labels.time} />
                        </div>
                        {call.kind === 'bill' && call.table_label ? (
                          <Link
                            href={`/orders/tables#table-${call.branch_id}-${call.table_label}`}
                            onClick={() => setOpen(false)}
                            className="rounded-md border px-2 py-1 text-[11px] font-semibold"
                          >
                            {labels.openBill}
                          </Link>
                        ) : null}
                        <form
                          action={async (data) => {
                            await resolveWaiterAction(data);
                            await load();
                          }}
                        >
                          <input type="hidden" name="id" value={call.id} />
                          <button type="submit" className="rounded-md bg-amber-600 px-2.5 py-1 text-[11px] font-semibold text-white" data-testid="bell-call-done">
                            {labels.done}
                          </button>
                        </form>
                      </div>
                    ))}
                  </section>
                ) : null}
                {feed.orders.length > 0 ? (
                  <section className="py-1">
                    <p className="px-4 pb-1 pt-2 text-[11px] font-semibold text-muted-foreground">{labels.newOrders}</p>
                    {feed.orders.map((order) => {
                      const Icon = ModeIcon(order.mode);
                      return (
                        <Link
                          key={order.id}
                          href={`/orders#order-${order.id}`}
                          onClick={() => setOpen(false)}
                          className="flex items-center gap-2 px-4 py-2 hover:bg-muted"
                          data-testid="bell-order"
                        >
                          <Icon className="h-4 w-4 shrink-0 text-muted-foreground" />
                          <span className="min-w-0 flex-1 truncate text-sm">
                            <span className="font-semibold">{fill(labels.orderNumber, { n: order.order_number })}</span>
                            <span className="text-muted-foreground"> · {where(order)}</span>
                          </span>
                          <Elapsed since={order.created_at} warnAfter={10} labels={labels.time} />
                        </Link>
                      );
                    })}
                    {feed.more > 0 ? <p className="px-4 py-1 text-[11px] text-muted-foreground">{fill(labels.more, { n: feed.more })}</p> : null}
                  </section>
                ) : null}
              </>
            )}
          </div>
          <Link
            href="/orders"
            onClick={() => setOpen(false)}
            className="block border-t border-border/60 px-4 py-3 text-center text-sm font-semibold text-primary hover:bg-muted"
          >
            {labels.all}
          </Link>
        </div>
      ) : null}
    </div>
  );
}
