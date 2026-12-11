/** A plan id from an address or a form: letters, digits, - and _ only, else null. */
export function cleanPlanId(value: unknown): string | null {
  const text = typeof value === 'string' ? value.trim() : '';
  return /^[A-Za-z0-9_-]{1,40}$/.test(text) ? text : null;
}
