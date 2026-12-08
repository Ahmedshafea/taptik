#!/usr/bin/env node
/**
 * Applies db/postgres/*.sql to the database in DATABASE_URL, in filename order,
 * each once, recorded in the _migrations table. Safe to run on every deploy.
 * Use the direct or session connection string (port 5432) for this script.
 */
import fs from 'node:fs';
import path from 'node:path';
import { connect } from './lib-db.mjs';

const dir = path.join(process.cwd(), 'db', 'postgres');
const client = await connect();
try {
  await client.query(`create table if not exists _migrations (
    name text primary key,
    applied_at text not null default (to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
  )`);
  const done = new Set((await client.query('select name from _migrations')).rows.map((r) => r.name));
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.sql')).sort();
  let applied = 0;
  for (const file of files) {
    if (done.has(file)) continue;
    const sql = fs.readFileSync(path.join(dir, file), 'utf8');
    await client.query('begin');
    try {
      await client.query(sql);
      await client.query('insert into _migrations (name) values ($1)', [file]);
      await client.query('commit');
      applied += 1;
      console.log(`applied ${file}`);
    } catch (error) {
      await client.query('rollback');
      throw new Error(`migration ${file} failed: ${error.message}`);
    }
  }
  console.log(applied ? `${applied} migration(s) applied.` : 'Database is up to date.');
} finally {
  await client.end();
}
