import { one, run } from './db';

/**
 * Rate limiting for the public entry points, kept in Postgres so every server
 * instance (and every cold start on Vercel) sees the same counts. Each check is
 * one atomic upsert. Counts are per key (IP, IP+email, IP+shop...).
 *
 * If the database can't be reached the request is let through: the action
 * behind it needs the database too, so it fails on its own.
 */

const DAY_MS = 24 * 60 * 60 * 1000;

export type LimitOptions = {
  /** Window length in milliseconds. */
  windowMs: number;
  /** Allowed hits per window. */
  max: number;
  /** Optional cap per rolling 24h from the first hit. */
  dayMax?: number;
};

export type LimitResult = { ok: true } | { ok: false; retryAfter: number };

type Row = { window_start: number; window_count: number; day_start: number; day_count: number; blocked_until: number };

function seconds(ms: number) {
  return Math.max(1, Math.ceil(ms / 1000));
}

/** Now and then, drop counters nobody has touched for two days. */
function sweep(now: number) {
  if (Math.random() > 0.01) return;
  void run('delete from rate_limits where updated_at < ? and blocked_until < ?', [now - 2 * DAY_MS, now]).catch(() => undefined);
}

/** Counts one hit and says whether it is allowed. */
export async function hit(bucket: string, key: string, options: LimitOptions): Promise<LimitResult> {
  const now = Date.now();
  let row: Row | null;
  try {
    row = await one<Row>(
      `insert into rate_limits as r (key, window_start, window_count, day_start, day_count, failure_start, updated_at)
       values (?, ?, 1, ?, 1, ?, ?)
       on conflict (key) do update set
         window_count = case when ? - r.window_start >= ? then 1 else r.window_count + 1 end,
         window_start = case when ? - r.window_start >= ? then ? else r.window_start end,
         day_count    = case when ? - r.day_start >= ? then 1 else r.day_count + 1 end,
         day_start    = case when ? - r.day_start >= ? then ? else r.day_start end,
         updated_at   = ?
       returning window_start, window_count, day_start, day_count, blocked_until`,
      [
        `${bucket}:${key}`, now, now, now, now,
        now, options.windowMs,
        now, options.windowMs, now,
        now, DAY_MS,
        now, DAY_MS, now,
        now,
      ]
    );
  } catch (error) {
    console.error('rate limit unavailable', (error as Error).message);
    return { ok: true };
  }
  sweep(now);
  if (!row) return { ok: true };
  if (row.blocked_until > now) return { ok: false, retryAfter: seconds(row.blocked_until - now) };
  if (row.window_count > options.max) return { ok: false, retryAfter: seconds(row.window_start + options.windowMs - now) };
  if (options.dayMax && row.day_count > options.dayMax) return { ok: false, retryAfter: seconds(row.day_start + DAY_MS - now) };
  return { ok: true };
}

/** Seconds left while the key is serving a temporary block (checked before doing work). */
export async function blockedFor(bucket: string, key: string): Promise<number> {
  try {
    const row = await one<{ blocked_until: number }>('select blocked_until from rate_limits where key = ?', [`${bucket}:${key}`]);
    const left = (row?.blocked_until ?? 0) - Date.now();
    return left > 0 ? Math.ceil(left / 1000) : 0;
  } catch {
    return 0;
  }
}

/**
 * Records a failed attempt. After `threshold` failures inside `spanMs` the key
 * is blocked for `blockMs`, and every failure returns a growing delay.
 */
export async function registerFailure(
  bucket: string,
  key: string,
  options: { threshold: number; spanMs: number; blockMs: number }
): Promise<{ delayMs: number; blocked: boolean }> {
  const now = Date.now();
  try {
    // counting and blocking happen in the same statement, so parallel failures can't slip past the threshold
    const row = await one<{ failures: number; blocked_until: number }>(
      `insert into rate_limits as r (key, window_start, day_start, failures, failure_start, updated_at)
       values (?, ?, ?, 1, ?, ?)
       on conflict (key) do update set
         failures      = case when ? - r.failure_start >= ? then 1 else r.failures + 1 end,
         failure_start = case when ? - r.failure_start >= ? then ? else r.failure_start end,
         updated_at    = ?
       returning failures, blocked_until`,
      [`${bucket}:${key}`, now, now, now, now, now, options.spanMs, now, options.spanMs, now, now]
    );
    const failures = row?.failures ?? 1;
    if (failures >= options.threshold) {
      await run('update rate_limits set blocked_until = ?, failures = 0, failure_start = ?, updated_at = ? where key = ?', [
        now + options.blockMs,
        now,
        now,
        `${bucket}:${key}`,
      ]);
      return { delayMs: 0, blocked: true };
    }
    return { delayMs: Math.min(1500, 150 * 2 ** (failures - 1)), blocked: false };
  } catch (error) {
    console.error('rate limit unavailable', (error as Error).message);
    return { delayMs: 0, blocked: false };
  }
}

export async function clearFailures(bucket: string, key: string): Promise<void> {
  await run('update rate_limits set failures = 0, failure_start = ?, updated_at = ? where key = ?', [
    Date.now(),
    Date.now(),
    `${bucket}:${key}`,
  ]).catch((error) => console.warn('[rate-limit] could not record', (error as Error).message));
}

/** Arabic reply for a throttled public request. */
export const RATE_MESSAGE_AR = 'محاولات كتير في وقت قصير. استنى شوية وحاول تاني.';
