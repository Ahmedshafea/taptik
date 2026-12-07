import fs from 'node:fs';
import path from 'node:path';
import initSqlJs, { type Database, type SqlValue } from 'sql.js';

/**
 * Local SQLite file database (data/app.db), executed through sql.js WebAssembly.
 * No native build, no Docker, no server: it works the same on Windows, macOS and Linux.
 */
const DB_DIR = path.join(process.cwd(), 'data');
const DB_FILE = path.join(DB_DIR, 'app.db');
const MIGRATIONS_DIR = path.join(process.cwd(), 'db', 'migrations');
const WASM_FILE = path.join(process.cwd(), 'node_modules', 'sql.js', 'dist', 'sql-wasm.wasm');

type Cache = typeof globalThis & { __loyaltyDb?: Promise<Database> };
const cache = globalThis as Cache;

function save(db: Database) {
  const tmp = `${DB_FILE}.tmp`;
  fs.writeFileSync(tmp, Buffer.from(db.export()));
  fs.renameSync(tmp, DB_FILE);
}

function applyMigrations(db: Database) {
  db.run(
    "create table if not exists _migrations (name text primary key, applied_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now')))"
  );

  const applied = new Set<string>();
  const read = db.prepare('select name from _migrations');
  while (read.step()) applied.add(String(read.getAsObject().name));
  read.free();

  if (!fs.existsSync(MIGRATIONS_DIR)) return;

  const files = fs
    .readdirSync(MIGRATIONS_DIR)
    .filter((file) => file.endsWith('.sql'))
    .sort();

  for (const file of files) {
    if (applied.has(file)) continue;
    const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8');
    db.run('BEGIN');
    try {
      db.exec(sql);
      db.run('insert into _migrations (name) values (?)', [file]);
      db.run('COMMIT');
    } catch (error) {
      db.run('ROLLBACK');
      throw new Error(`migration ${file} failed: ${(error as Error).message}`);
    }
  }
}

async function init(): Promise<Database> {
  fs.mkdirSync(DB_DIR, { recursive: true });

  if (!fs.existsSync(WASM_FILE)) {
    throw new Error('sql.js is missing. Run "npm install" in the project folder.');
  }

  const wasm = fs.readFileSync(WASM_FILE);
  const SQL = await initSqlJs({
    wasmBinary: wasm.buffer.slice(wasm.byteOffset, wasm.byteOffset + wasm.byteLength) as ArrayBuffer,
  });
  const db = fs.existsSync(DB_FILE) ? new SQL.Database(fs.readFileSync(DB_FILE)) : new SQL.Database();
  db.run('PRAGMA foreign_keys = ON');
  applyMigrations(db);
  save(db);
  return db;
}

export function getDb(): Promise<Database> {
  if (!cache.__loyaltyDb) cache.__loyaltyDb = init();
  return cache.__loyaltyDb;
}

export async function all<T = Record<string, unknown>>(sql: string, params: SqlValue[] = []): Promise<T[]> {
  const db = await getDb();
  const stmt = db.prepare(sql);
  try {
    stmt.bind(params);
    const rows: T[] = [];
    while (stmt.step()) rows.push(stmt.getAsObject() as T);
    return rows;
  } finally {
    stmt.free();
  }
}

export async function one<T = Record<string, unknown>>(sql: string, params: SqlValue[] = []): Promise<T | null> {
  const rows = await all<T>(sql, params);
  return rows[0] ?? null;
}

/** Single write statement; the database file is saved immediately after. */
export async function run(sql: string, params: SqlValue[] = []): Promise<void> {
  const db = await getDb();
  db.run(sql, params);
  save(db);
}

/** Several writes in one transaction, saved once. */
export async function write(statements: { sql: string; params?: SqlValue[] }[]): Promise<void> {
  const db = await getDb();
  db.run('BEGIN');
  try {
    for (const statement of statements) db.run(statement.sql, statement.params ?? []);
    db.run('COMMIT');
  } catch (error) {
    db.run('ROLLBACK');
    throw error;
  }
  save(db);
}

/**
 * One real transaction on the shared connection. The callback must be
 * synchronous: sql.js runs on a single connection, so awaiting inside a
 * transaction would let another request write into the middle of it.
 */
export async function withTransaction<T>(fn: (db: Database) => T): Promise<T> {
  const db = await getDb();
  db.run('BEGIN IMMEDIATE');
  try {
    const result = fn(db);
    db.run('COMMIT');
    save(db);
    return result;
  } catch (error) {
    db.run('ROLLBACK');
    throw error;
  }
}

export function selectOne<T>(db: Database, sql: string, params: SqlValue[] = []): T | null {
  const statement = db.prepare(sql);
  try {
    statement.bind(params);
    if (!statement.step()) return null;
    return statement.getAsObject() as T;
  } finally {
    statement.free();
  }
}

export function selectAll<T>(db: Database, sql: string, params: SqlValue[] = []): T[] {
  const statement = db.prepare(sql);
  try {
    statement.bind(params);
    const rows: T[] = [];
    while (statement.step()) rows.push(statement.getAsObject() as T);
    return rows;
  } finally {
    statement.free();
  }
}

export function mutate(db: Database, sql: string, params: SqlValue[] = []): void {
  db.run(sql, params);
}

export function nowIso() {
  return new Date().toISOString();
}

export function newId() {
  return crypto.randomUUID();
}
