import { Pool, types, type PoolClient } from 'pg';

/**
 * Postgres (Supabase) data access.
 *
 * The rest of the app writes SQL with `?` placeholders (it started on SQLite);
 * they are turned into `$1, $2...` here. Timestamps are stored as ISO text and
 * flags as 0/1 integers, exactly as before, so queries did not have to change.
 *
 * DATABASE_URL must point at the Supabase connection pooler in transaction
 * mode (port 6543) when running on Vercel.
 */

// count(*) and other bigint results come back as strings by default.
types.setTypeParser(20, (value) => Number(value)); // int8
types.setTypeParser(1700, (value) => Number(value)); // numeric

export type SqlValue = string | number | null | boolean | Uint8Array;
export type Tx = PoolClient;

type Cache = typeof globalThis & { __loyaltyPool?: Pool };
const cache = globalThis as Cache;

function pool(): Pool {
  if (!cache.__loyaltyPool) {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) throw new Error('DATABASE_URL is not set.');
    const local = /@(localhost|127\.0\.0\.1)[:/]/.test(connectionString) || connectionString.includes('host=/');
    cache.__loyaltyPool = new Pool({
      connectionString,
      max: Number(process.env.DB_POOL_MAX ?? 5),
      idleTimeoutMillis: 10_000,
      ssl: local ? undefined : { rejectUnauthorized: false },
    });
  }
  return cache.__loyaltyPool;
}

/** `?` → `$n`, leaving question marks inside quoted strings alone. */
export function toPg(sql: string): string {
  let out = '';
  let n = 0;
  let quote: string | null = null;
  for (let i = 0; i < sql.length; i += 1) {
    const ch = sql[i]!;
    if (quote) {
      out += ch;
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === "'" || ch === '"') {
      quote = ch;
      out += ch;
      continue;
    }
    if (ch === '?') {
      n += 1;
      out += `$${n}`;
      continue;
    }
    out += ch;
  }
  return out;
}

function norm(params: SqlValue[]): unknown[] {
  return params.map((value) => (typeof value === 'boolean' ? (value ? 1 : 0) : value));
}

type Runner = Pool | PoolClient;

async function query<T>(runner: Runner, sql: string, params: SqlValue[]): Promise<T[]> {
  const result = await runner.query(toPg(sql), norm(params));
  return result.rows as T[];
}

export async function all<T = Record<string, unknown>>(sql: string, params: SqlValue[] = []): Promise<T[]> {
  return query<T>(pool(), sql, params);
}

export async function one<T = Record<string, unknown>>(sql: string, params: SqlValue[] = []): Promise<T | null> {
  const rows = await all<T>(sql, params);
  return rows[0] ?? null;
}

/** Single write statement. */
export async function run(sql: string, params: SqlValue[] = []): Promise<void> {
  await query(pool(), sql, params);
}

/** Several writes in one transaction. */
export async function write(statements: { sql: string; params?: SqlValue[] }[]): Promise<void> {
  await withTransaction(async (tx) => {
    for (const statement of statements) await query(tx, statement.sql, statement.params ?? []);
  });
}

/** One real transaction on one pooled connection. */
export async function withTransaction<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
  const client = await pool().connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

export async function selectOne<T>(tx: Tx, sql: string, params: SqlValue[] = []): Promise<T | null> {
  const rows = await query<T>(tx, sql, params);
  return rows[0] ?? null;
}

export async function selectAll<T>(tx: Tx, sql: string, params: SqlValue[] = []): Promise<T[]> {
  return query<T>(tx, sql, params);
}

export async function mutate(tx: Tx, sql: string, params: SqlValue[] = []): Promise<void> {
  await query(tx, sql, params);
}

export function nowIso() {
  return new Date().toISOString();
}

export function newId() {
  return crypto.randomUUID();
}
