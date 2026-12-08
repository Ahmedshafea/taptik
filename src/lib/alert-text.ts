/**
 * Builds an alert's title and body in the viewer's language from the values
 * stored with it. Rows written before alerts kept their values (params null)
 * show the Arabic text they were saved with.
 */
type Translate = (key: string, values?: Record<string, string | number>) => string;

const KNOWN = new Set(['card_velocity', 'cashier_rejections', 'cashier_outlier']);

export function alertText(
  alert: { type: string; title: string; body: string | null; params?: string | null },
  t: Translate
): { title: string; body: string | null } {
  if (!alert.params || !KNOWN.has(alert.type)) return { title: alert.title, body: alert.body };
  let values: Record<string, string | number>;
  try {
    values = JSON.parse(alert.params) as Record<string, string | number>;
  } catch {
    return { title: alert.title, body: alert.body };
  }
  return { title: t(`${alert.type}.title`, values), body: t(`${alert.type}.body`, values) };
}
