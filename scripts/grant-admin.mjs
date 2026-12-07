#!/usr/bin/env node
/**
 * Makes one existing account the platform admin: npm run admin:grant -- you@shop.com
 * Nothing in the app grants this by itself, so a fresh install cannot hand
 * platform powers to whoever signs up first.
 */
import fs from 'node:fs';
import path from 'node:path';
import initSqlJs from 'sql.js';

const dbFile = path.join(process.cwd(), 'data', 'app.db');
const wasmFile = path.join(process.cwd(), 'node_modules', 'sql.js', 'dist', 'sql-wasm.wasm');
const email = (process.argv[2] ?? '').trim().toLowerCase();

if (!email) {
  console.error('Usage: npm run admin:grant -- you@example.com');
  process.exit(1);
}
if (!fs.existsSync(dbFile)) {
  console.error('No database yet. Run: npm run db:migrate');
  process.exit(1);
}

const SQL = await initSqlJs({ wasmBinary: fs.readFileSync(wasmFile) });
const db = new SQL.Database(fs.readFileSync(dbFile));

const rows = db.exec('select id, email, is_platform_admin from staff where lower(email) = ' + JSON.stringify(email));
if (!rows.length || !rows[0].values.length) {
  console.error(`No staff row for ${email}.`);
  process.exit(1);
}

db.run('update staff set is_platform_admin = 1, updated_at = ? where lower(email) = ?', [new Date().toISOString(), email]);
fs.writeFileSync(`${dbFile}.tmp`, Buffer.from(db.export()));
fs.renameSync(`${dbFile}.tmp`, dbFile);
db.close();
console.log(`Platform admin granted to ${email}.`);
