// Database access. Uses a real Postgres (e.g. Supabase, Neon, Railway) when DATABASE_URL is set,
// otherwise falls back to an embedded PGlite database (Postgres compiled to WASM) so the app
// runs locally with zero setup. Both speak the same SQL.

import { SCHEMA_SQL } from "./schema";

export interface Queryable {
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]>;
}
export interface Db extends Queryable {
  tx<T>(fn: (q: Queryable) => Promise<T>): Promise<T>;
  kind: "postgres" | "pglite";
}

const globalForDb = globalThis as unknown as { __tripsplitDb?: Promise<Db> };

export function getDb(): Promise<Db> {
  if (!globalForDb.__tripsplitDb) {
    globalForDb.__tripsplitDb = (process.env.DATABASE_URL ? connectPostgres(process.env.DATABASE_URL) : connectPglite()).catch(
      (err) => {
        globalForDb.__tripsplitDb = undefined; // retry on next request
        throw err;
      },
    );
  }
  return globalForDb.__tripsplitDb;
}

async function connectPostgres(url: string): Promise<Db> {
  const pg = await import("pg");
  const { Pool, types } = pg.default ?? pg;
  types.setTypeParser(1082, (v: string) => v); // date -> "YYYY-MM-DD"
  types.setTypeParser(20, (v: string) => Number(v)); // int8 -> number
  const local = /localhost|127\.0\.0\.1/.test(url);
  const pool = new Pool({
    connectionString: url,
    max: Number(process.env.DATABASE_POOL_SIZE ?? 5),
    ssl: local || process.env.DATABASE_SSL === "false" ? undefined : { rejectUnauthorized: false },
    idleTimeoutMillis: 10_000,
  });
  await pool.query(SCHEMA_SQL);
  return {
    kind: "postgres",
    async query(sql, params) {
      const r = await pool.query(sql, params as unknown[]);
      return r.rows;
    },
    async tx(fn) {
      const client = await pool.connect();
      try {
        await client.query("begin");
        const result = await fn({
          async query(sql, params) {
            return (await client.query(sql, params as unknown[])).rows;
          },
        });
        await client.query("commit");
        return result;
      } catch (e) {
        await client.query("rollback").catch(() => {});
        throw e;
      } finally {
        client.release();
      }
    },
  };
}

async function connectPglite(): Promise<Db> {
  const { PGlite, types } = await import("@electric-sql/pglite");
  const dir = process.env.PGLITE_DIR ?? (process.env.VERCEL ? undefined : "./.data/pglite");
  if (!process.env.VERCEL) console.warn(`[tripsplit] DATABASE_URL not set - using embedded PGlite at ${dir ?? "memory"}`);
  else console.warn("[tripsplit] DATABASE_URL not set - using in-memory PGlite. Data will NOT persist.");
  if (dir) (await import("node:fs")).mkdirSync(dir, { recursive: true }); // first run on a fresh clone
  const db = new PGlite(dir, {
    parsers: {
      [types.DATE]: (v: string) => v,
      [types.INT8]: (v: string) => Number(v),
    },
  });
  await db.exec(SCHEMA_SQL);
  // PGlite is single-connection: serialise transactions with a simple promise queue.
  let chain: Promise<unknown> = Promise.resolve();
  const run = <T>(fn: () => Promise<T>): Promise<T> => {
    const next = chain.then(fn, fn);
    chain = next.catch(() => {});
    return next;
  };
  const q: Queryable = {
    async query(sql, params) {
      return (await db.query(sql, params as unknown[])).rows as never;
    },
  };
  return {
    kind: "pglite",
    query: (sql, params) => run(() => q.query(sql, params)),
    tx: (fn) =>
      run(() =>
        db.transaction(async (t) =>
          fn({
            async query(sql, params) {
              return (await t.query(sql, params as unknown[])).rows as never;
            },
          }),
        ),
      ),
  };
}
