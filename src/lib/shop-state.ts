/** Where a shop stands, for the admin's list and filters. Computed from the subscription row and the clock. */
export const SHOP_STATES = ['pending', 'trial', 'active', 'grace', 'ended', 'stopped', 'archived'] as const;
export type ShopState = (typeof SHOP_STATES)[number];

const DAY_MS = 86_400_000;

export function shopState(
  shop: { archived_at?: string | null; sub_status: string | null; sub_trial_ends_at: string | null; sub_period_end: string | null },
  graceDays: number,
  now = Date.now()
): ShopState {
  if (shop.archived_at) return 'archived';
  if (!shop.sub_status || shop.sub_status === 'canceled') return 'stopped';
  if (shop.sub_status === 'pending') return 'pending';
  const end = shop.sub_status === 'trialing' ? shop.sub_trial_ends_at ?? shop.sub_period_end : shop.sub_period_end;
  const endMs = end ? new Date(end).getTime() : 0;
  if (now <= endMs) return shop.sub_status === 'trialing' ? 'trial' : 'active';
  if (now <= endMs + graceDays * DAY_MS) return 'grace';
  return 'ended';
}
