import "server-only";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import * as schema from "./schema";
import { MIGRATIONS } from "./migrations";

export type DB = PostgresJsDatabase<typeof schema>;
export { schema };

export class DatabaseNotConfigured extends Error {
  constructor() { super("DATABASE_URL is not set"); }
}

const globalRef = globalThis as unknown as { __fwDb?: Promise<DB> };

function databaseUrl() {
  return process.env.DATABASE_URL || process.env.POSTGRES_URL || "";
}

/** True when the app can reach a database: a real Postgres, or the embedded dev database. */
export function isDatabaseConfigured() {
  return Boolean(databaseUrl()) || !process.env.VERCEL;
}

/** "postgres" in production, "embedded" for zero-config local development. */
export function databaseKind(): "postgres" | "embedded" {
  return databaseUrl() ? "postgres" : "embedded";
}

async function connect(): Promise<DB> {
  const url = databaseUrl();
  if (url) {
    const postgres = (await import("postgres")).default;
    const { drizzle } = await import("drizzle-orm/postgres-js");
    // prepare:false keeps us compatible with transaction poolers (Neon, Supabase, PgBouncer).
    const client = postgres(url, { prepare: false, max: 5, idle_timeout: 20, onnotice: () => {} });
    await client.begin(async tx => {
      await tx`SELECT pg_advisory_xact_lock(74210001)`;
      await tx`CREATE TABLE IF NOT EXISTS _migrations (id integer PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())`;
      const done = new Set((await tx`SELECT id FROM _migrations`).map(r => Number(r.id)));
      for (let i = 0; i < MIGRATIONS.length; i++) {
        if (done.has(i)) continue;
        await tx.unsafe(MIGRATIONS[i]);
        await tx`INSERT INTO _migrations (id) VALUES (${i})`;
      }
    });
    return drizzle(client, { schema });
  }

  if (process.env.VERCEL) throw new DatabaseNotConfigured();

  // Local development without Postgres: an embedded Postgres (PGlite) stored in ./.data
  const { PGlite } = await import("@electric-sql/pglite");
  const { drizzle } = await import("drizzle-orm/pglite");
  const client = new PGlite(process.env.PGLITE_DIR ?? "./.data/pglite");
  await client.exec(`CREATE TABLE IF NOT EXISTS _migrations (id integer PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())`);
  const done = new Set((await client.query<{ id: number }>(`SELECT id FROM _migrations`)).rows.map(r => Number(r.id)));
  for (let i = 0; i < MIGRATIONS.length; i++) {
    if (done.has(i)) continue;
    await client.transaction(async tx => {
      await tx.exec(MIGRATIONS[i]);
      await tx.query(`INSERT INTO _migrations (id) VALUES ($1)`, [i]);
    });
  }
  return drizzle(client, { schema }) as unknown as DB;
}

/** Connected, migrated database. The connection is reused across requests. */
export function db(): Promise<DB> {
  if (!globalRef.__fwDb) {
    globalRef.__fwDb = connect().catch(err => {
      globalRef.__fwDb = undefined;
      throw err;
    });
  }
  return globalRef.__fwDb;
}

export function newId() {
  return crypto.randomUUID();
}
