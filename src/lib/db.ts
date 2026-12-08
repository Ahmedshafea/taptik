import { Client, Pool, types, type PoolClient } from 'pg';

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
export type Tx = PoolClient | Client;

type Cache = typeof globalThis & { __loyaltyPool?: Pool };
const cache = globalThis as Cache;

function databaseUrl(): string {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error('DATABASE_URL is not set.');
  return connectionString;
}

function sslFor(connectionString: string) {
  const local = /@(localhost|127\.0\.0\.1)[:/]/.test(connectionString) || connectionString.includes('host=/');
  return local ? undefined : { rejectUnauthorized: false };
}

function pool(): Pool {
  if (!cache.__loyaltyPool) {
    const connectionString = databaseUrl();
    cache.__loyaltyPool = new Pool({
      connectionString,
      max: Number(process.env.DB_POOL_MAX ?? 5),
      idleTimeoutMillis: 10_000,
      ssl: sslFor(connectionString),
    });
  }
  return cache.__loyaltyPool;
}

/* ---------------------------------------------------------------------------
 * Cloudflare Workers
 *
 * A Worker may not keep a database connection from one request to the next
 * (the next request fails), and it may open only six connections at a time.
 * So on Workers each request gets one connection of its own, through
 * Hyperdrive when the HYPERDRIVE binding exists (Cloudflare keeps the real
 * connections warm), else straight to DATABASE_URL. Plain queries share it
 * (pg runs them one after another); a transaction gets its own. The request's
 * connection is closed shortly after its last query.
 * ------------------------------------------------------------------------- */

type WorkerContext = {
  env?: { HYPERDRIVE?: { connectionString: string } };
  ctx?: { waitUntil(promise: Promise<unknown>): void };
};

function workerContext(): WorkerContext | null {
  if (typeof navigator === 'undefined' || navigator.userAgent !== 'Cloudflare-Workers') return null;
  const context = (globalThis as Record<symbol, unknown>)[Symbol.for('__cloudflare-context__')] as WorkerContext | undefined;
  return context ?? null;
}

function workerClient(context: WorkerContext): Client {
  const hyperdrive = context.env?.HYPERDRIVE?.connectionString;
  const connectionString = hyperdrive ?? databaseUrl();
  const client = new Client({ connectionString, ssl: hyperdrive ? undefined : sslFor(connectionString) });
  // A socket the runtime closes after the response must not crash the Worker.
  client.on('error', (error) => console.warn('[db] connection closed', error.message));
  return client;
}

type RequestConnection = { client: Promise<Client>; pending: number; timer?: ReturnType<typeof setTimeout>; done: () => void };
const requestConnections = new WeakMap<object, RequestConnection>();
const CLOSE_AFTER_IDLE_MS = 30;

async function onRequestConnection<T>(context: WorkerContext, fn: (client: Client) => Promise<T>): Promise<T> {
  const key = (context.ctx ?? context) as object;
  let entry = requestConnections.get(key);
  if (!entry) {
    const client = workerClient(context);
    let done!: () => void;
    const closed = new Promise<void>((resolve) => (done = resolve));
    context.ctx?.waitUntil(closed);
    const created: RequestConnection = {
      client: client.connect().then(() => client),
      pending: 0,
      done,
    };
    created.client.catch(() => {
      requestConnections.delete(key);
      done();
    });
    requestConnections.set(key, created);
    entry = created;
  }
  const current = entry;
  current.pending += 1;
  if (current.timer) clearTimeout(current.timer);
  try {
    return await fn(await current.client);
  } finally {
    current.pending -= 1;
    if (current.pending === 0) {
      current.timer = setTimeout(() => {
        if (current.pending > 0 || requestConnections.get(key) !== current) return;
        requestConnections.delete(key);
        current.client
          .then((client) => client.end())
          .catch(() => undefined)
          .finally(current.done);
      }, CLOSE_AFTER_IDLE_MS);
    }
  }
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

type Runner = Pool | PoolClient | Client;

async function query<T>(runner: Runner, sql: string, params: SqlValue[]): Promise<T[]> {
  const result = await runner.query(toPg(sql), norm(params));
  return result.rows as T[];
}

export async function all<T = Record<string, unknown>>(sql: string, params: SqlValue[] = []): Promise<T[]> {
  const context = workerContext();
  if (context) return onRequestConnection(context, (client) => query<T>(client, sql, params));
  return query<T>(pool(), sql, params);
}

export async function one<T = Record<string, unknown>>(sql: string, params: SqlValue[] = []): Promise<T | null> {
  const rows = await all<T>(sql, params);
  return rows[0] ?? null;
}

/** Single write statement. */
export async function run(sql: string, params: SqlValue[] = []): Promise<void> {
  await all(sql, params);
}

/** Several writes in one transaction. */
export async function write(statements: { sql: string; params?: SqlValue[] }[]): Promise<void> {
  await withTransaction(async (tx) => {
    for (const statement of statements) await query(tx, statement.sql, statement.params ?? []);
  });
}

/** One real transaction on one pooled connection. */
export async function withTransaction<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
  const context = workerContext();
  if (context) {
    // its own connection, so other queries of the request never land inside it
    const client = workerClient(context);
    await client.connect();
    try {
      await client.query('BEGIN');
      const result = await fn(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      await client.end().catch(() => undefined);
    }
  }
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
