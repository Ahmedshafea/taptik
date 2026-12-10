/** Carries "the bill of table N was closed" from the action to the next render, for 15 seconds. */
export const BILL_RESULT_COOKIE = 'bill_result';

export type BillResult = { msg: 'paid' | 'alreadyClosed' | 'invalid'; table: string };

export function readBillResult(raw: string | undefined): BillResult | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<BillResult>;
    if (value.msg !== 'paid' && value.msg !== 'alreadyClosed' && value.msg !== 'invalid') return null;
    return { msg: value.msg, table: String(value.table ?? '').slice(0, 20) };
  } catch {
    return null;
  }
}
