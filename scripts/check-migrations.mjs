#!/usr/bin/env node
/**
 * Runs before `next build`. It only reads: every file in db/postgres must be
 * listed in the database's _migrations table. If one is missing, the build
 * stops, so new code that needs a new column never reaches the live site
 * before the column exists. Apply the missing file (npm run db:migrate with
 * the direct connection, or the Supabase SQL editor), then deploy again.
 *
 * Without DATABASE_URL (a plain local build) the check is skipped.
 */
import fs from 'node:fs';
import path from 'node:path';

const dir = path.join(process.cwd(), 'db', 'postgres');
const files = fs.readdirSync(dir).filter((f) => f.endsWith('.sql')).sort();

const envHasUrl = Boolean(process.env.DATABASE_URL) || ['.env.local', '.env'].some((f) => {
  const p = path.join(process.cwd(), f);
  return fs.existsSync(p) && /^\s*DATABASE_URL\s*=/m.test(fs.readFileSync(p, 'utf8'));
});
if (!envHasUrl) {
  console.warn('[migrations] DATABASE_URL not set: check skipped.');
  process.exit(0);
}

const { connect } = await import('./lib-db.mjs');
let client;
try {
  client = await connect();
  const done = new Set((await client.query('select name from _migrations')).rows.map((r) => r.name));
  const missing = files.filter((f) => !done.has(f));
  if (missing.length) {
    console.error(`\n[migrations] The database is missing: ${missing.join(', ')}`);
    console.error('[migrations] Apply them first, then deploy again. Build stopped.\n');
    process.exit(1);
  }
  console.log(`[migrations] Database is up to date (${files.length} files).`);
} catch (error) {
  console.error(`[migrations] Could not check the database: ${error.message}`);
  process.exit(1);
} finally {
  await client?.end().catch(() => undefined);
}
