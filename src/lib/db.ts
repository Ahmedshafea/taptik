import { AsyncLocalStorage } from 'node:async_hooks';
import { Client, Pool, types, type PoolClient } from 'pg';
import { revalidateTag } from 'next/cache';
import { SUPABASE_ROOT_CA } from './supabase-ca';
import { workUnitAsyncStorage } from 'next/dist/server/app-render/work-unit-async-storage.external';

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

function isLocal(connectionString: string): boolean {
  return /@(localhost|127\.0\.0\.1)[:/]/.test(connectionString) || connectionString.includes('host=/');
}

/**
 * TLS to the database with the server certificate checked against the Supabase
 * root CA, so a machine in the middle cannot pose as the database. A local
 * database has no TLS. DATABASE_SSL_CA (a PEM) replaces the CA for another
 * provider; DATABASE_SSL=no-verify is an emergency switch back to the old
 * unchecked TLS, to set on Vercel only if the check ever fails.
 */
function sslFor(connectionString: string) {
  if (isLocal(connectionString)) return undefined;
  if (process.env.DATABASE_SSL === 'no-verify') return { rejectUnauthorized: false };
  return { ca: process.env.DATABASE_SSL_CA?.trim() || SUPABASE_ROOT_CA, rejectUnauthorized: true };
}

/** sslmode and friends in the URL would override the setting above inside pg, so they are dropped. */
function withoutSslParams(connectionString: string): string {
  try {
    const url = new URL(connectionString);
    for (const name of ['sslmode', 'sslcert', 'sslkey', 'sslrootcert', 'uselibpqcompat', 'ssl']) url.searchParams.delete(name);
    return url.toString();
  } catch {
    return connectionString;
  }
}

function pool(): Pool {
  if (!cache.__loyaltyPool) {
    const connectionString = databaseUrl();
    cache.__loyaltyPool = new Pool({
      connectionString: withoutSslParams(connectionString),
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
  // Through Hyperdrive, Cloudflare makes the TLS connection to the database itself.
  // Straight from a Worker, its socket cannot be given a custom CA, so the only TLS
  // possible is unchecked: that is refused unless DATABASE_SSL=no-verify says so on
  // purpose (the same emergency switch as on Vercel). Use the HYPERDRIVE binding.
  if (!hyperdrive && !isLocal(connectionString) && process.env.DATABASE_SSL !== 'no-verify') {
    throw new Error('[db] on Cloudflare the database is reached through the HYPERDRIVE binding (or set DATABASE_SSL=no-verify knowingly)');
  }
  const client = new Client({
    connectionString,
    ssl: hyperdrive || isLocal(connectionString) ? undefined : { rejectUnauthorized: false },
  });
  // A socket the runtime closes after the response must not crash the Worker.
  client.on('error', (error) => console.warn('[db] connection closed', error.message));
  return client;
}

type RequestConnection = {
  client: Promise<Client>;
  pending: number;
  timer?: ReturnType<typeof setTimeout>;
  done: () => void;
  /** queries of the request run one at a time, so a shop query's short transaction never takes in another query */
  queue: Promise<unknown>;
};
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
      queue: Promise.resolve(),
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
  // wait for the queries before this one, whatever their outcome
  const turn = current.queue.then(async () => fn(await current.client));
  current.queue = turn.catch(() => undefined);
  try {
    return await turn;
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

/* ---------------------------------------------------------------------------
 * Shop scope (row level security)
 *
 * Once a request knows which shop it is working for (requireApp), every query it
 * sends runs in a short transaction that first sets app.merchant_id. The policies
 * on the shop tables (migration 0020) then let it see and write only that shop's
 * rows, so a query that forgets `merchant_id = ?` still cannot reach another shop.
 * Code with no shop (guests, crons, the platform admin) sets nothing and is
 * unchanged. A check that must look across shops (is this link taken?) runs
 * inside unscoped().
 * ------------------------------------------------------------------------- */

/*
 * Where the scope lives: Next keeps one store object per request (the same one
 * through a server action and the render after it, and for a layout and its page).
 * The shop id is kept against that object, so it holds for the whole request
 * whichever component set it. This store is internal to Next (checked on 15.5,
 * and next is pinned to an exact version in package.json). If it ever goes away,
 * every query still names its shop itself (the scope is a second wall), the
 * error is sent to Sentry once per server, and the CI test "the shop scope is
 * applied" (/api/health/scope) fails before such an update is merged.
 */
const ADMIN = Symbol('platform console: never scoped');
const requestScopes = new WeakMap<object, string | typeof ADMIN>();
const unscopedRuns = new AsyncLocalStorage<true>();
const SCOPE_ID = /^[A-Za-z0-9_-]{1,80}$/;
let warnedNoStore = false;

function requestStore(): object | null {
  try {
    return (workUnitAsyncStorage.getStore() as object | undefined) ?? null;
  } catch {
    return null;
  }
}

/**
 * From here on, this request's queries are limited to one shop. null marks a
 * platform-console request, which is never limited, even if a layout also names
 * the admin's own shop.
 */
export function enterShopScope(merchantId: string | null): void {
  if (merchantId !== null && !SCOPE_ID.test(merchantId)) throw new Error('invalid merchant id for the shop scope');
  const store = requestStore();
  if (!store) {
    if (merchantId && !warnedNoStore && process.env.NODE_ENV === 'production') {
      warnedNoStore = true;
      const message = '[db] no request store: shop scope not applied (Next internal changed?)';
      console.error(message);
      // to Sentry as an error, not just a log line, so it is seen at once
      void import('@sentry/nextjs').then((Sentry) => Sentry.captureMessage(message, 'error')).catch(() => undefined);
    }
    return;
  }
  if (merchantId === null) requestScopes.set(store, ADMIN);
  else if (requestScopes.get(store) !== ADMIN) requestScopes.set(store, merchantId);
}

/** Runs fn with no shop limit, for the few checks that must see every shop. */
export function unscoped<T>(fn: () => Promise<T>): Promise<T> {
  return unscopedRuns.run(true, fn);
}

function scopedMerchant(): string | null {
  if (unscopedRuns.getStore()) return null;
  const store = requestStore();
  if (!store) return null;
  const scope = requestScopes.get(store);
  return typeof scope === 'string' ? scope : null;
}

/* ---------------------------------------------------------------------------
 * The cached public menu (repo.ts, getPublicMenu) is cleared here, on every write
 * to a table it is built from, so no edit path can forget to clear it.
 * ------------------------------------------------------------------------- */

export const PUBLIC_MENU_TAG = 'public-menu';
const MENU_WRITE =
  /^\s*(?:with\b[\s\S]*?\b)?(?:insert\s+into|update|delete\s+from)\s+(?:public\.)?(menu_sections|menu_items|menu_item_option_groups|menu_item_options|addon_groups|addon_options|addon_links|offers|offer_targets|meal_components|order_offers|branches|programs|merchants|order_ratings)\b/i;

const menuWritesInTx = new WeakSet<object>();

function afterWrite(sql: string, runner?: object): void {
  if (!MENU_WRITE.test(sql)) return;
  // inside a transaction, cleared again after COMMIT so no reader caches the old rows meanwhile
  if (runner) menuWritesInTx.add(runner);
  clearMenuCache();
}

function clearMenuCache(): void {
  try {
    revalidateTag(PUBLIC_MENU_TAG);
  } catch {
    // outside a request (scripts) or during a render: the 5-minute expiry covers it
  }
}

/** BEGIN plus the shop setting in one round trip; the id is checked by enterShopScope. */
function beginFor(merchantId: string | null): string {
  return merchantId ? `BEGIN; SELECT set_config('app.merchant_id', '${merchantId}', true)` : 'BEGIN';
}

/**
 * `?` → `$n`, leaving question marks inside quoted strings alone.
 * Known limit: a `?` in an SQL comment or a Postgres operator that contains one
 * (jsonb `?`, `?|`, `?&`) is also taken for a placeholder. Write such checks with
 * jsonb_exists() / jsonb_exists_any() / jsonb_exists_all() instead.
 */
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
  afterWrite(sql, runner instanceof Pool ? undefined : runner);
  return result.rows as T[];
}

/** A shop's query in its own short transaction on the given connection, so the setting never outlives it. */
async function scopedQuery<T>(client: PoolClient | Client, merchantId: string, sql: string, params: SqlValue[]): Promise<T[]> {
  try {
    await client.query(beginFor(merchantId));
    const rows = await query<T>(client, sql, params);
    await client.query('COMMIT');
    if (menuWritesInTx.has(client)) {
      menuWritesInTx.delete(client);
      clearMenuCache();
    }
    return rows;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  }
}

export async function all<T = Record<string, unknown>>(sql: string, params: SqlValue[] = []): Promise<T[]> {
  const merchantId = scopedMerchant();
  const context = workerContext();
  if (context) {
    // Workers: the request's own connection; a shop's query gets the same short transaction as on Vercel
    return onRequestConnection(context, (client) =>
      merchantId ? scopedQuery<T>(client, merchantId, sql, params) : query<T>(client, sql, params)
    );
  }
  if (!merchantId) return query<T>(pool(), sql, params);
  const client = await pool().connect();
  try {
    return await scopedQuery<T>(client, merchantId, sql, params);
  } finally {
    client.release();
  }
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
      await client.query(beginFor(scopedMerchant()));
      const result = await fn(client);
      await client.query('COMMIT');
      if (menuWritesInTx.has(client)) {
        menuWritesInTx.delete(client);
        clearMenuCache();
      }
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
    await client.query(beginFor(scopedMerchant()));
    const result = await fn(client);
    await client.query('COMMIT');
    if (menuWritesInTx.has(client)) {
      menuWritesInTx.delete(client);
      clearMenuCache();
    }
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
