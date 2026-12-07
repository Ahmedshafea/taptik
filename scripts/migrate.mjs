#!/usr/bin/env node
/**
 * Applies every SQL file in db/migrations to the local SQLite file (data/app.db).
 * Runs before `npm run dev`, `npm run build` and `npm run start`, or on demand
 * with `npm run db:migrate`. Nothing to install: SQLite runs as WebAssembly.
 */
import fs from 'node:fs';
import path from 'node:path';
import initSqlJs from 'sql.js';

const root = process.cwd();
const dataDir = path.join(root, 'data');
const dbFile = path.join(dataDir, 'app.db');
const migrationsDir = path.join(root, 'db', 'migrations');
const wasmFile = path.join(root, 'node_modules', 'sql.js', 'dist', 'sql-wasm.wasm');

async function main() {
  fs.mkdirSync(dataDir, { recursive: true });

  if (!fs.existsSync(wasmFile)) {
    console.error('sql.js is not installed yet. Run: npm install');
    process.exit(1);
  }

  const SQL = await initSqlJs({ wasmBinary: fs.readFileSync(wasmFile) });
  const db = fs.existsSync(dbFile) ? new SQL.Database(fs.readFileSync(dbFile)) : new SQL.Database();
  db.run('PRAGMA foreign_keys = ON');
  db.run(
    "create table if not exists _migrations (name text primary key, applied_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now')))"
  );

  const applied = new Set();
  const read = db.prepare('select name from _migrations');
  while (read.step()) applied.add(read.getAsObject().name);
  read.free();

  const files = fs
    .readdirSync(migrationsDir)
    .filter((file) => file.endsWith('.sql'))
    .sort();

  let count = 0;
  for (const file of files) {
    if (applied.has(file)) continue;
    const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
    db.run('BEGIN');
    try {
      db.exec(sql);
      db.run('insert into _migrations (name) values (?)', [file]);
      db.run('COMMIT');
      count += 1;
      console.log(`applied ${file}`);
    } catch (error) {
      db.run('ROLLBACK');
      console.error(`migration failed: ${file}\n${error.message}`);
      process.exit(1);
    }
  }

  const tmp = `${dbFile}.tmp`;
  fs.writeFileSync(tmp, Buffer.from(db.export()));
  fs.renameSync(tmp, dbFile);
  db.close();

  console.log(count > 0 ? `database ready (${count} migration(s) applied)` : 'database is up to date');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
