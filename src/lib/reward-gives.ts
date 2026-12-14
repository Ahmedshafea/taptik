/**
 * What a loyalty reward gives, so an order can price it by itself: a menu item free,
 * any item of a section free, a percentage off or an amount off. null: the reward is
 * only handed over by the cashier (free text, as rewards were before).
 */
export type RewardGives =
  | { kind: 'item'; item_id: string }
  | { kind: 'section'; section_id: string }
  | { kind: 'percent'; value: number }
  | { kind: 'amount'; value: number }
  | null;

export const REWARD_KINDS = ['item', 'section', 'percent', 'amount'] as const;

export function parseGives(kind: unknown, itemId: unknown, sectionId: unknown, value: unknown): RewardGives {
  const id = (raw: unknown) => {
    const text = String(raw ?? '').trim();
    return /^[A-Za-z0-9-]{1,64}$/.test(text) ? text : '';
  };
  const amount = Number(String(value ?? '').replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))));
  switch (String(kind ?? '')) {
    case 'item':
      return id(itemId) ? { kind: 'item', item_id: id(itemId) } : null;
    case 'section':
      return id(sectionId) ? { kind: 'section', section_id: id(sectionId) } : null;
    case 'percent':
      return Number.isFinite(amount) && amount > 0 ? { kind: 'percent', value: Math.min(100, Math.round(amount * 100) / 100) } : null;
    case 'amount':
      return Number.isFinite(amount) && amount > 0 ? { kind: 'amount', value: Math.min(1_000_000, Math.round(amount * 100) / 100) } : null;
    default:
      return null;
  }
}

/** The reward's columns as stored (program_rewards, programs, orders). */
export function givesColumns(gives: RewardGives): [string | null, string | null, string | null, number | null] {
  if (!gives) return [null, null, null, null];
  if (gives.kind === 'item') return ['item', gives.item_id, null, null];
  if (gives.kind === 'section') return ['section', null, gives.section_id, null];
  return [gives.kind, null, null, gives.value];
}

export function givesFromRow(row: Record<string, unknown>): RewardGives {
  return parseGives(row.reward_kind, row.reward_item_id, row.reward_section_id, row.reward_value);
}

/**
 * What the reward takes off an order: one unit of the item (the dearest eligible unit for
 * a section), a share of what the items cost after offers, or an amount up to that.
 */
export function rewardDiscount(
  gives: RewardGives,
  lines: { item_id: string; section_id: string; unit: number; qty: number }[],
  base: number
): number {
  const round = (value: number) => Math.round(value * 100) / 100;
  if (!gives || base <= 0) return 0;
  if (gives.kind === 'percent') return round(Math.min(base, (base * gives.value) / 100));
  if (gives.kind === 'amount') return round(Math.min(base, gives.value));
  const eligible = lines.filter((line) => line.qty > 0 && (gives.kind === 'item' ? line.item_id === gives.item_id : line.section_id === gives.section_id));
  if (eligible.length === 0) return 0;
  return round(Math.min(base, Math.max(...eligible.map((line) => line.unit))));
}
