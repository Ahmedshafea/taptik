/**
 * An offer's name inside a line that already says «خصم …» / "Discount …": a name
 * that itself starts with that word ("خصم صابر") would read «خصم خصم صابر».
 */
export function offerInLine(name: string | null | undefined): string {
  const value = (name ?? '').trim();
  return value.replace(/^(خصم|discount)\s+/i, '') || value;
}
