import { Pool } from 'pg';
import { config } from './config';
import { MIGRATIONS_SQL } from './migrations';

/**
 * Minimal database surface every module depends on. Production uses a pg Pool;
 * tests inject PGlite (real Postgres compiled to WASM) through setDb(), so the
 * exact production SQL — including FOR UPDATE SKIP LOCKED — runs in tests
 * without an external Postgres.
 */
export interface Db {
  query<T = Record<string, unknown>>(text: string, params?: unknown[]): Promise<{ rows: T[]; rowCount: number }>;
}

/** Hosted Postgres needs TLS; a local server usually has none (from keyline/jobline). */
export function sslFor(conn: string): false | { rejectUnauthorized: false } {
  if (/sslmode=disable/.test(conn) || /@(localhost|127\.0\.0\.1)(:\d+)?\//.test(conn)) return false;
  return { rejectUnauthorized: false };
}

let pool: Pool | null = null;
let injected: Db | null = null;

export function db(): Db {
  if (injected) return injected;
  if (!pool) {
    pool = new Pool({
      connectionString: config.databaseUrl,
      ssl: sslFor(config.databaseUrl),
      max: 10,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 8_000,
    });
  }
  return pool as unknown as Db;
}

/** Test hook: swap the database implementation. Pass null to restore the pool. */
export function setDb(d: Db | null): void {
  injected = d;
}

export async function closeDb(): Promise<void> {
  const p = pool;
  pool = null;
  if (p) await p.end();
}

/** Idempotent schema creation; safe to run on every boot. Statements run one
 *  by one so the same code works over pg's simple protocol and PGlite's
 *  extended protocol (which rejects multi-statement queries). */
export async function migrate(): Promise<void> {
  const statements = MIGRATIONS_SQL.split(/;\s*\n/)
    .map((s) => s.trim())
    .filter((s) => s.replace(/--.*$/gm, '').trim().length > 0);
  for (const statement of statements) {
    await db().query(statement);
  }
}
