/**
 * Database access. Maintainer: Sirah Digital.
 *
 * - Production: Neon serverless Postgres when DATABASE_URL points at Neon; any other DATABASE_URL (self-hosted
 *   Supabase on the VPS, see deploy/) uses node-postgres. DB_DRIVER=neon|pg overrides the guess.
 * - Local / demo: embedded PGlite (Postgres compiled to WASM). Data dir: PGLITE_DIR or ./.data/pglite
 *   (on Vercel without DATABASE_URL it uses /tmp, i.e. an ephemeral demo database that re-seeds on cold start).
 *
 * Usage (server only):  const db = await getDb();  await db.select().from(items)
 */
import "server-only";
import * as schema from "./schema";
import { MIGRATIONS } from "./migrations.generated";
import { databaseDriver } from "@/lib/deploy-env";
import type { PgliteDatabase } from "drizzle-orm/pglite";

export type DB = PgliteDatabase<typeof schema>;
export { schema };

type RawExec = (sql: string) => Promise<void>;
type RawQuery = (sql: string, params?: unknown[]) => Promise<{ rows: Record<string, unknown>[] }>;
/** Runs fn on ONE database connection (a session advisory lock must be taken and released on the same connection). */
type OnOneConnection = <T>(fn: (exec: RawExec, query: RawQuery) => Promise<T>) => Promise<T>;

const g = globalThis as unknown as { __lbeDb?: Promise<DB> };

export function isDemoDatabase() {
  return !process.env.DATABASE_URL;
}

async function connect(): Promise<{ db: DB; exec: RawExec; query: RawQuery; session: OnOneConnection }> {
  const driver = databaseDriver(process.env.DATABASE_URL);
  if (driver === "pg") {
    // Self-hosted Postgres (Supabase on the VPS, or any standard server): node-postgres over TCP
    const { Pool } = await import("pg");
    const { drizzle } = await import("drizzle-orm/node-postgres");
    const ssl = /sslmode=(require|verify-full|verify-ca)/.test(process.env.DATABASE_URL!) ? { rejectUnauthorized: false } : undefined;
    const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: Number(process.env.DB_POOL_MAX) || 10, ssl });
    pool.on("error", (e) => console.error("[db] idle client error", e));
    const db = drizzle(pool, { schema }) as unknown as DB;
    return {
      db,
      exec: async (sql) => { await pool.query(sql); },
      query: async (sql, params) => { const r = await pool.query(sql, params as unknown[]); return { rows: r.rows }; },
      session: async (fn) => {
        const client = await pool.connect();
        try {
          return await fn(async (sql) => { await client.query(sql); }, async (sql, params) => ({ rows: (await client.query(sql, params as unknown[])).rows }));
        } finally {
          client.release();
        }
      },
    };
  }
  if (driver === "neon") {
    const { Pool, neonConfig } = await import("@neondatabase/serverless");
    if (typeof WebSocket !== "undefined") neonConfig.webSocketConstructor = WebSocket;
    const { drizzle } = await import("drizzle-orm/neon-serverless");
    const pool = new Pool({ connectionString: process.env.DATABASE_URL });
    const db = drizzle(pool, { schema }) as unknown as DB;
    return {
      db,
      exec: async (sql) => { await pool.query(sql); },
      query: async (sql, params) => { const r = await pool.query(sql, params as unknown[]); return { rows: r.rows }; },
      session: async (fn) => {
        const client = await pool.connect();
        try {
          return await fn(async (sql) => { await client.query(sql); }, async (sql, params) => ({ rows: (await client.query(sql, params as unknown[])).rows }));
        } finally {
          client.release();
        }
      },
    };
  }
  const { PGlite } = await import("@electric-sql/pglite");
  const { drizzle } = await import("drizzle-orm/pglite");
  const dir = process.env.PGLITE_DIR || (process.env.VERCEL ? "/tmp/lbe-pglite" : "./.data/pglite");
  if (dir !== "memory://") {
    const fs = await import("node:fs");
    fs.mkdirSync(dir, { recursive: true });
  }
  const client = new PGlite(dir);
  await client.waitReady;
  const db = drizzle(client, { schema }) as DB;
  return {
    db,
    exec: async (sql) => { await client.exec(sql); },
    query: async (sql, params) => { const r = await client.query(sql, params as unknown[]); return { rows: r.rows as Record<string, unknown>[] }; },
    session: async (fn) => fn(async (sql) => { await client.exec(sql); }, async (sql, params) => { const r = await client.query(sql, params as unknown[]); return { rows: r.rows as Record<string, unknown>[] }; }),
  };
}

const MIGRATION_LOCK = 424242;
const LOCK_WAIT_MS = 60_000;

/**
 * Applies pending migrations. Fast path: nothing pending, no lock at all (almost every cold start).
 * Otherwise the advisory lock is taken and released on ONE connection (a pooled query per statement could take the
 * lock on one connection and "release" it on another, leaving every later cold start waiting forever: 16 Dec 2026),
 * and never waits more than a minute for another instance.
 */
async function migrate(session: OnOneConnection) {
  await session(async (exec, query) => {
    await exec(`CREATE TABLE IF NOT EXISTS __migrations (name text PRIMARY KEY, applied_at timestamptz DEFAULT now())`);
    const pending = async () => {
      const done = new Set((await query(`SELECT name FROM __migrations`)).rows.map((r) => String(r.name)));
      return MIGRATIONS.filter((m) => !done.has(m.name));
    };
    if (!(await pending()).length) return;
    const until = Date.now() + LOCK_WAIT_MS;
    let locked = false;
    while (!locked) {
      locked = (await query(`SELECT pg_try_advisory_lock(${MIGRATION_LOCK}) AS ok`)).rows[0]?.ok === true;
      if (locked) break;
      if (!(await pending()).length) return; // another instance finished them
      if (Date.now() > until) throw new Error("Database migrations are locked by another server for over a minute");
      await new Promise((r) => setTimeout(r, 500));
    }
    try {
      for (const m of await pending()) {
        for (const stmt of m.sql.split("--> statement-breakpoint")) {
          if (stmt.trim()) await exec(stmt);
        }
        await query(`INSERT INTO __migrations(name) VALUES ($1)`, [m.name]);
      }
    } finally {
      await exec(`SELECT pg_advisory_unlock(${MIGRATION_LOCK})`);
    }
  });
}

/** One-off version 2 steps for databases created before v2. Guarded by settings keys; never blocks boot. */
async function upgradeExisting(db: DB) {
  try {
    const { eq } = await import("drizzle-orm");
    const flag = async (key: string) => (await db.select().from(schema.settings).where(eq(schema.settings.key, key)).limit(1))[0]?.value === true;
    const mark = (key: string) => db.insert(schema.settings).values({ key, value: true })
      .onConflictDoUpdate({ target: schema.settings.key, set: { value: true } });
    const { backfillV2, seedV2Demo } = await import("./seed-v2");
    if (!(await flag("migrations.v2_backfill_done"))) {
      await backfillV2(db);
      await mark("migrations.v2_backfill_done");
    }
    if (process.env.SEED_V2_DEMO === "1" && !(await flag("migrations.v2_demo_seeded"))) {
      await seedV2Demo(db);
      await mark("migrations.v2_demo_seeded");
    }
  } catch (e) {
    console.error("[db] version 2 upgrade step failed (boot continues):", e);
  }
  try {
    const { eq } = await import("drizzle-orm");
    const flag = async (key: string) => (await db.select().from(schema.settings).where(eq(schema.settings.key, key)).limit(1))[0]?.value === true;
    const mark = (key: string) => db.insert(schema.settings).values({ key, value: true })
      .onConflictDoUpdate({ target: schema.settings.key, set: { value: true } });
    const { seedV3Reference, seedV3Demo } = await import("./seed-v3");
    if (!(await flag("migrations.v3_reference_done"))) {
      await seedV3Reference(db);
      await mark("migrations.v3_reference_done");
    }
    if (process.env.SEED_V2_DEMO === "1" && !(await flag("migrations.v3_demo_seeded"))) {
      await seedV3Demo(db);
      await mark("migrations.v3_demo_seeded");
    }
  } catch (e) {
    console.error("[db] version 3 upgrade step failed (boot continues):", e);
  }
  try {
    const { eq } = await import("drizzle-orm");
    const flag = async (key: string) => (await db.select().from(schema.settings).where(eq(schema.settings.key, key)).limit(1))[0]?.value === true;
    const mark = (key: string) => db.insert(schema.settings).values({ key, value: true })
      .onConflictDoUpdate({ target: schema.settings.key, set: { value: true } });
    // TNFRS draft rows (Tamil Nadu), loaded turned off for the owner to approve on the rule table page
    if (!(await flag("migrations.v4_tnfrs_loaded"))) {
      const { seedTnfrsRules } = await import("./seed-tnfrs");
      await seedTnfrsRules(db);
      await mark("migrations.v4_tnfrs_loaded");
    }
  } catch (e) {
    console.error("[db] TNFRS rule load failed (boot continues):", e);
  }
  try {
    const { eq } = await import("drizzle-orm");
    const flag = async (key: string) => (await db.select().from(schema.settings).where(eq(schema.settings.key, key)).limit(1))[0]?.value === true;
    // v6: the client's MASTER BOQ as nine BOQ categories, mapped to the survey systems
    if (!(await flag("migrations.v6_master_boq_loaded"))) {
      const { loadMasterBoq } = await import("./seed-master-boq");
      await loadMasterBoq(db);
      await db.insert(schema.settings).values({ key: "migrations.v6_master_boq_loaded", value: true })
        .onConflictDoUpdate({ target: schema.settings.key, set: { value: true } });
    }
  } catch (e) {
    console.error("[db] Master BOQ load failed (boot continues):", e);
  }
  try {
    const { eq } = await import("drizzle-orm");
    const flag = async (key: string) => (await db.select().from(schema.settings).where(eq(schema.settings.key, key)).limit(1))[0]?.value === true;
    const mark = (key: string) => db.insert(schema.settings).values({ key, value: true })
      .onConflictDoUpdate({ target: schema.settings.key, set: { value: true } });
    const { seedV5Reference, seedV5DemoUsers } = await import("./seed-v5");
    // v5 (Quotation Reference Pack): price categories + pricing / company defaults, never overwriting owner values
    if (!(await flag("migrations.v5_reference_done"))) {
      await seedV5Reference(db);
      await mark("migrations.v5_reference_done");
    }
    // demo logins for the new roles: only on the demo database (never on a production DATABASE_URL unless asked)
    if ((isDemoDatabase() || process.env.SEED_V2_DEMO === "1") && !(await flag("migrations.v5_demo_users_done"))) {
      await seedV5DemoUsers(db);
      await mark("migrations.v5_demo_users_done");
    }
  } catch (e) {
    console.error("[db] version 5 upgrade step failed (boot continues):", e);
  }
  try {
    const { eq } = await import("drizzle-orm");
    const flag = async (key: string) => (await db.select().from(schema.settings).where(eq(schema.settings.key, key)).limit(1))[0]?.value === true;
    // AMC invoices raised before migration 0009 carry their contract and period only in the line text: link them once
    if (!(await flag("migrations.v5_amc_invoice_links_done"))) {
      const { linkLegacyAmcInvoices } = await import("@/lib/amc-billing");
      const r = await linkLegacyAmcInvoices(db);
      console.log(`[db] AMC invoice links: ${r.linked.length} linked, ${r.duplicates.length} possible double billings, ${r.unmatched.length} not matched`,
        r.duplicates.length || r.unmatched.length ? JSON.stringify({ duplicates: r.duplicates, unmatched: r.unmatched }) : "");
      // keep the result where the owner can read it later (settings page / support), and mark the step done
      await db.insert(schema.settings).values({ key: "migrations.v5_amc_invoice_links_report", value: r as never })
        .onConflictDoUpdate({ target: schema.settings.key, set: { value: r as never } });
      await db.insert(schema.settings).values({ key: "migrations.v5_amc_invoice_links_done", value: true })
        .onConflictDoUpdate({ target: schema.settings.key, set: { value: true } });
    }
  } catch (e) {
    console.error("[db] AMC invoice link step failed (boot continues):", e);
  }
  try {
    const { eq } = await import("drizzle-orm");
    const flag = async (key: string) => (await db.select().from(schema.settings).where(eq(schema.settings.key, key)).limit(1))[0]?.value === true;
    // v9 (0026): salesperson on quotations, orders, proformas and invoices made before the field existed
    if (!(await flag("migrations.v9_salesperson_backfill_done"))) {
      const { backfillSalesperson } = await import("@/lib/salesperson-server");
      const r = await backfillSalesperson(db);
      console.log(`[db] salesperson backfill: ${r.quotations} quotations, ${r.orders} orders, ${r.invoices} invoices, ${r.proformas} proformas`);
      await db.insert(schema.settings).values({ key: "migrations.v9_salesperson_backfill_done", value: true })
        .onConflictDoUpdate({ target: schema.settings.key, set: { value: true } });
    }
  } catch (e) {
    console.error("[db] salesperson backfill failed (boot continues):", e);
  }
  try {
    // v6: the owner is Jagan. Rename the demo owner login once, only while it still has the old demo name
    const { and, eq } = await import("drizzle-orm");
    await db.update(schema.users).set({ name: "Jagan (Owner)" })
      .where(and(eq(schema.users.email, "admin@lbe.demo"), eq(schema.users.name, "Karthick (Owner)")));
  } catch (e) {
    console.error("[db] owner rename step failed (boot continues):", e);
  }
}

async function init(): Promise<DB> {
  const { db, query, session } = await connect();
  await migrate(session);
  const { rows } = await query(`SELECT count(*)::int AS n FROM users`);
  if (Number(rows[0]?.n ?? 0) === 0) {
    const { seed } = await import("./seed");
    await seed(db);
  }
  // also after a fresh seed: the steps seed() does not cover (TNFRS rows, Master BOQ, AMC links) are flag-guarded,
  // so a new database gets them on its first boot instead of only after a restart
  await upgradeExisting(db);
  return db;
}

export function getDb(): Promise<DB> {
  if (!g.__lbeDb) {
    g.__lbeDb = init().catch((e) => {
      g.__lbeDb = undefined;
      throw e;
    });
  }
  return g.__lbeDb;
}
