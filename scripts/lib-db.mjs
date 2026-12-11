// Shared Postgres connection for the command-line scripts. Reads DATABASE_URL
// from the environment, or from .env.local / .env when present.
import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';

function loadEnvFile(file) {
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const match = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
    if (!match || process.env[match[1]] !== undefined) continue;
    process.env[match[1]] = match[2].replace(/^["']|["']$/g, '');
  }
}
loadEnvFile(path.join(process.cwd(), '.env.local'));
loadEnvFile(path.join(process.cwd(), '.env'));

export async function connect() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    console.error('DATABASE_URL is not set. Copy .env.example to .env.local and fill it in.');
    process.exit(1);
  }
  const local = /@(localhost|127\.0\.0\.1)[:/]/.test(connectionString) || connectionString.includes('host=/');
  // TLS checked against the Supabase root CA, as in src/lib/db.ts (same switches)
  const ssl = local
    ? undefined
    : process.env.DATABASE_SSL === 'no-verify'
      ? { rejectUnauthorized: false }
      : { ca: process.env.DATABASE_SSL_CA?.trim() || fs.readFileSync(path.join(process.cwd(), 'certs', 'supabase-root-2021.crt'), 'utf8'), rejectUnauthorized: true };
  let url = connectionString;
  try {
    const parsed = new URL(connectionString);
    for (const name of ['sslmode', 'sslcert', 'sslkey', 'sslrootcert', 'uselibpqcompat', 'ssl']) parsed.searchParams.delete(name);
    url = parsed.toString();
  } catch {
    // not a URL: used as given
  }
  // fail in seconds, not minutes, so a build on a machine that cannot reach the
  // database is told so and carries on instead of hanging
  const client = new pg.Client({ connectionString: url, ssl, connectionTimeoutMillis: 8000 });
  await client.connect();
  return client;
}
