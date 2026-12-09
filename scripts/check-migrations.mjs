#!/usr/bin/env node
/**
 * Runs before `next build` and only reads: every file in db/postgres must be listed
 * in the database's _migrations table, so code that needs a new column never reaches
 * the live site before the column exists.
 *
 * It is a safety net, never the reason a deploy cannot build, so it says exactly what
 * it did and only stops the build in the one case it can actually judge:
 *
 *   no DATABASE_URL anywhere ....... skipped: no database is configured for this build
 *   MIGRATION_CHECK=skip ........... skipped: asked for explicitly
 *   the database is unreachable .... skipped with a warning: that is the build machine's
 *                                    network, not this code, and a preview must still build
 *   migrations are missing ......... VERCEL_ENV=production (or a plain local build): the
 *                                    build stops. A preview: a warning only.
 *   everything applied ............. passes
 */
import fs from 'node:fs';
import path from 'node:path';

const SKIP = '[migrations] skipped:';

function done(message) {
  console.log(`${SKIP} ${message}`);
  process.exit(0);
}

const optOut = (process.env.MIGRATION_CHECK ?? '').trim().toLowerCase();
if (['skip', 'off', '0', 'false'].includes(optOut)) done('MIGRATION_CHECK is set to skip.');

const dir = path.join(process.cwd(), 'db', 'postgres');
const files = fs.readdirSync(dir).filter((f) => f.endsWith('.sql')).sort();

const envHasUrl =
  Boolean(process.env.DATABASE_URL) ||
  ['.env.local', '.env'].some((f) => {
    const p = path.join(process.cwd(), f);
    return fs.existsSync(p) && /^\s*DATABASE_URL\s*=/m.test(fs.readFileSync(p, 'utf8'));
  });
if (!envHasUrl) done(`no DATABASE_URL is set, so there is no database to check (${files.length} migration files ship with the build).`);

const { connect } = await import('./lib-db.mjs');
let client;
let names;
try {
  client = await connect();
  names = (await client.query('select name from _migrations')).rows.map((r) => r.name);
} catch (error) {
  // a build machine that cannot reach the database must still produce a build
  console.warn(`${SKIP} could not reach the database (${error.message}). Nothing was checked.`);
  process.exit(0);
} finally {
  await client?.end().catch(() => undefined);
}

const applied = new Set(names);
const missing = files.filter((f) => !applied.has(f));
if (missing.length === 0) {
  console.log(`[migrations] database is up to date (${files.length} files).`);
  process.exit(0);
}

const where = process.env.VERCEL_ENV ?? 'local';
if (where === 'preview' || where === 'development') {
  console.warn(`[migrations] warning: the database is missing ${missing.join(', ')}.`);
  console.warn('[migrations] a preview build carries on; apply them before this reaches production.');
  process.exit(0);
}

console.error(`\n[migrations] The database is missing: ${missing.join(', ')}`);
console.error('[migrations] Apply them first (npm run db:migrate with the direct connection, or the Supabase SQL editor), then deploy again.');
console.error('[migrations] Set MIGRATION_CHECK=skip to build anyway. Build stopped.\n');
process.exit(1);
