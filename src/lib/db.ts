import { Pool } from "pg";

declare global {
  // eslint-disable-next-line no-var
  var __submarinePgPool: Pool | undefined;
  // eslint-disable-next-line no-var
  var __submarineSchemaReady: Promise<void> | undefined;
}

export function isDatabaseConfigured(): boolean {
  return Boolean(process.env.DATABASE_URL && process.env.DATABASE_URL.trim().length > 0);
}

export function getPgPool(): Pool {
  if (!globalThis.__submarinePgPool) {
    const connectionString = process.env.DATABASE_URL!;
    const needsSsl =
      !/localhost|127\.0\.0\.1/.test(connectionString) &&
      !/sslmode=disable/.test(connectionString);
    globalThis.__submarinePgPool = new Pool({
      connectionString,
      max: 8,
      idleTimeoutMillis: 15_000,
      ssl: needsSsl ? { rejectUnauthorized: false } : undefined,
    });
  }
  return globalThis.__submarinePgPool;
}

export async function ensureSchema(): Promise<void> {
  if (!isDatabaseConfigured()) return;
  if (!globalThis.__submarineSchemaReady) {
    globalThis.__submarineSchemaReady = (async () => {
      const pool = getPgPool();
      await pool.query(`
        CREATE TABLE IF NOT EXISTS submarine_rooms (
          code TEXT PRIMARY KEY,
          visibility TEXT NOT NULL DEFAULT 'public',
          status TEXT NOT NULL DEFAULT 'lobby',
          version INTEGER NOT NULL DEFAULT 1,
          state JSONB NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `);
      await pool.query(`
        CREATE INDEX IF NOT EXISTS idx_submarine_rooms_public_lobby
          ON submarine_rooms (visibility, status, updated_at DESC);
      `);
    })().catch((err) => {
      globalThis.__submarineSchemaReady = undefined;
      throw err;
    });
  }
  return globalThis.__submarineSchemaReady;
}
