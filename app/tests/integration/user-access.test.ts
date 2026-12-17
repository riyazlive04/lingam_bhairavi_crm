/** v6: saving per-user access (audit, session bump, self lock, presets) and changing your own password. */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { users } from "@/db/schema";
import { freshSeededDb, scalar, type TestDb } from "./helpers";

const jar = new Map<string, string>();
vi.mock("next/headers", () => ({ cookies: async () => ({ set: (k: string, v: string) => jar.set(k, v), get: (k: string) => (jar.has(k) ? { value: jar.get(k) } : undefined) }) }));

let t: TestDb;
beforeAll(async () => { t = await freshSeededDb(); });
afterAll(async () => { await t?.close(); });

const idOf = async (email: string) => (await t.db.select({ id: users.id }).from(users).where(eq(users.email, email)))[0].id;

describe("per-user access", () => {
  it("grants purchase the item master, audits it and signs them out", async () => {
    const { saveUserAccess } = await import("@/lib/user-access");
    const admin = await idOf("admin@lbe.demo"), buyer = await idOf("purchase@lbe.demo");
    const sv = await scalar(t.client, "select session_version from users where id = $1", [buyer]);
    const { MODULES, effectiveAccess } = await import("@/lib/rbac");
    const ticks = Object.fromEntries(MODULES.map((m) => [m, m === "items" ? { read: true, write: true } : effectiveAccess("purchase", m)]));
    await saveUserAccess(t.db, admin, buyer, { mode: "ticks", ticks });
    const [row] = await t.db.select({ access: users.access, sv: users.sessionVersion }).from(users).where(eq(users.id, buyer));
    expect(row.access).toEqual({ items: { write: true } });
    expect(row.sv).toBe(sv + 1);
    expect(await scalar(t.client, "select count(*)::int from audit_log where action = 'access_change' and entity_id = $1", [buyer])).toBe(1);
    const [log] = (await t.client.query<{ changes: Record<string, unknown> }>("select changes from audit_log where action = 'access_change' and entity_id = $1", [buyer])).rows;
    expect(log.changes.items).toEqual(["read", "write"]);
  });

  it("reset goes back to the role defaults", async () => {
    const { saveUserAccess } = await import("@/lib/user-access");
    const admin = await idOf("admin@lbe.demo"), buyer = await idOf("purchase@lbe.demo");
    await saveUserAccess(t.db, admin, buyer, { mode: "reset" });
    const [row] = await t.db.select({ access: users.access }).from(users).where(eq(users.id, buyer));
    expect(row.access).toBeNull();
  });

  it("the BDO preset sets the sales role and switches off masters and reports", async () => {
    const { saveUserAccess } = await import("@/lib/user-access");
    const { canRead, canWrite, parseOverrides } = await import("@/lib/rbac");
    const admin = await idOf("admin@lbe.demo"), acc = await idOf("accounts@lbe.demo");
    await saveUserAccess(t.db, admin, acc, { mode: "preset", key: "bdo" });
    const [row] = await t.db.select({ role: users.role, access: users.access }).from(users).where(eq(users.id, acc));
    expect(row.role).toBe("sales");
    const who = { role: "sales" as const, access: parseOverrides(row.access) };
    expect(canWrite(who, "orders")).toBe(true);
    expect(canRead(who, "reports")).toBe(false);
    expect(canRead(who, "items")).toBe(false);
    expect(canWrite(who, "stock")).toBe(false);
    expect(canRead(who, "stock")).toBe(true);
  });

  it("an admin cannot remove their own settings or users access", async () => {
    const { saveUserAccess, AccessError } = await import("@/lib/user-access");
    const { MODULES } = await import("@/lib/rbac");
    const admin = await idOf("admin@lbe.demo");
    const ticks = Object.fromEntries(MODULES.map((m) => [m, { read: true, write: m !== "users" }]));
    await expect(saveUserAccess(t.db, admin, admin, { mode: "ticks", ticks })).rejects.toBeInstanceOf(AccessError);
    await expect(saveUserAccess(t.db, admin, admin, { mode: "preset", key: "bdo" })).rejects.toBeInstanceOf(AccessError);
  });
});

describe("own password", () => {
  it("checks the current password, clears the first-login flag and bumps the session", async () => {
    const { changeOwnPassword } = await import("@/lib/account");
    const id = await idOf("engineer@lbe.demo");
    await t.db.update(users).set({ mustChangePassword: true }).where(eq(users.id, id));
    const sv = await scalar(t.client, "select session_version from users where id = $1", [id]);
    expect(await changeOwnPassword(t.db, id, { current: "wrong", next: "Hosur2026site", confirm: "Hosur2026site" })).toMatch(/current password/);
    expect(await changeOwnPassword(t.db, id, { current: "Demo@123", next: "short", confirm: "short" })).toMatch(/8 characters/);
    expect(await changeOwnPassword(t.db, id, { current: "Demo@123", next: "Hosur2026site", confirm: "Hosur2026site" })).toBeNull();
    const [row] = await t.db.select().from(users).where(eq(users.id, id));
    expect(row.mustChangePassword).toBe(false);
    expect(row.sessionVersion).toBe(sv + 1);
    expect(await bcrypt.compare("Hosur2026site", row.passwordHash)).toBe(true);
    expect(await scalar(t.client, "select count(*)::int from audit_log where action = 'password_change' and entity_id = $1", [id])).toBe(1);
  });

  it("existing users are not forced to change their password by the migration", async () => {
    expect(await scalar(t.client, "select count(*)::int from users where must_change_password and email not like '%@lbe.demo'")).toBe(0);
  });
});
