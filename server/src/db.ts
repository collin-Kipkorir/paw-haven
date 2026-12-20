import { DatabaseSync } from 'node:sqlite';
import { DATABASE_PATH } from './env.js';
import { MIGRATIONS } from './schema.js';

export const db = new DatabaseSync(DATABASE_PATH);
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');
db.exec('PRAGMA busy_timeout = 5000;');
db.exec('PRAGMA synchronous = NORMAL;');

type SqlValue = string | number | bigint | null | Uint8Array;

function clean(params: unknown[]): SqlValue[] {
  return params.map((p) => {
    if (p === undefined) return null;
    if (typeof p === 'boolean') return p ? 1 : 0;
    return p as SqlValue;
  });
}

export function all<T = Record<string, unknown>>(sql: string, ...params: unknown[]): T[] {
  return db.prepare(sql).all(...clean(params)) as unknown as T[];
}

export function get<T = Record<string, unknown>>(sql: string, ...params: unknown[]): T | undefined {
  return db.prepare(sql).get(...clean(params)) as unknown as T | undefined;
}

export function run(sql: string, ...params: unknown[]): { changes: number; lastInsertRowid: number } {
  const r = db.prepare(sql).run(...clean(params));
  return { changes: Number(r.changes), lastInsertRowid: Number(r.lastInsertRowid) };
}

let txDepth = 0;

/** Run fn inside a transaction. Nested calls use savepoints. Uses BEGIN IMMEDIATE to take the write lock up front. */
export function tx<T>(fn: () => T): T {
  const depth = txDepth;
  const savepoint = `sp_${depth}`;
  if (depth === 0) {
    db.exec('BEGIN IMMEDIATE');
  } else {
    db.exec(`SAVEPOINT ${savepoint}`);
  }
  txDepth += 1;
  try {
    const result = fn();
    txDepth -= 1;
    if (depth === 0) db.exec('COMMIT');
    else db.exec(`RELEASE ${savepoint}`);
    return result;
  } catch (err) {
    txDepth -= 1;
    if (depth === 0) {
      try {
        db.exec('ROLLBACK');
      } catch {
        /* already rolled back */
      }
    } else {
      try {
        db.exec(`ROLLBACK TO ${savepoint}`);
        db.exec(`RELEASE ${savepoint}`);
      } catch {
        /* ignore */
      }
    }
    throw err;
  }
}

export function migrate(): void {
  db.exec('CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL);');
  const applied = new Set(all<{ version: number }>('SELECT version FROM schema_migrations').map((r) => r.version));
  for (const migration of MIGRATIONS) {
    if (applied.has(migration.version)) continue;
    tx(() => {
      db.exec(migration.sql);
      run('INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)', migration.version, new Date().toISOString());
    });
  }
}

migrate();
