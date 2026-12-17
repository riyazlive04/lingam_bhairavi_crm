/**
 * v8: an area switched off in Settings > Users > Access is enforced on the server: saving audits it, the middleware
 * sends the page to /forbidden, the export route refuses, and the server action refuses, while other areas still work.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { NextRequest } from "next/server";
import { users } from "@/db/schema";
import { freshSeededDb, scalar, type TestDb } from "./helpers";

let t: TestDb;
const jar = new Map<string, string>();
vi.mock("@/db", () => ({ getDb: async () => t.db }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: (k: string) => (jar.has(k) ? { value: jar.get(k) } : undefined), set: () => {} }), headers: async () => new Headers() }));
vi.mock("next/navigation", () => ({ redirect: (u: string) => { throw new Error(`REDIRECT ${u}`); }, notFound: () => { throw new Error("NOT_FOUND"); } }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

beforeAll(async () => { t = await freshSeededDb(); });
afterAll(async () => { await t?.close(); });

const idOf = async (email: string) => (await t.db.select({ id: users.id }).from(users).where(eq(users.email, email)))[0].id;

/** signs in as the user (the token carries their access and session version, as the login route does) */
async function signIn(id: number) {
  const { signSession, SESSION_COOKIE } = await import("@/lib/session");
  const { parseOverrides } = await import("@/lib/rbac");
  const [u] = await t.db.select().from(users).where(eq(users.id, id));
  const token = await signSession({ id: u.id, name: u.name, email: u.email, role: u.role as "accounts", access: parseOverrides(u.access) }, u.sessionVersion);
  jar.set(SESSION_COOKIE, token);
  return token;
}

describe("billing areas", () => {
  let acc: number;

  it("saves Payables switched off for Accounts, keeps the rest, and audits the area", async () => {
    const { saveUserAccess, ticksFromForm } = await import("@/lib/user-access");
    const { MODULES, areasOf, effectiveAccess } = await import("@/lib/rbac");
    const admin = await idOf("admin@lbe.demo");
    acc = await idOf("accounts@lbe.demo");
    // the form the editor posts: role defaults with the Payables box unticked
    const form = new FormData();
    for (const m of MODULES) {
      const e = effectiveAccess("accounts", m);
      if (e.read) form.set(`r:${m}`, "on");
      if (e.write) form.set(`w:${m}`, "on");
      for (const a of areasOf(m)) if (e.read && !(m === "billing" && a.key === "payables")) form.set(`a:${m}:${a.key}`, "on");
    }
    await saveUserAccess(t.db, admin, acc, { mode: "ticks", ticks: ticksFromForm(form) });
    const [row] = await t.db.select({ access: users.access }).from(users).where(eq(users.id, acc));
    expect(row.access).toEqual({ billing: { areas: { payables: false } } });
    const [log] = (await t.client.query<{ changes: Record<string, unknown> }>("select changes from audit_log where action = 'access_change' and entity_id = $1", [acc])).rows;
    expect(log.changes["billing.payables"]).toEqual(["on", "off"]);
    expect(log.changes.billing).toBeUndefined();
  });

  it("the middleware sends /billing/payables to /forbidden but opens /billing/receivables", async () => {
    const { middleware } = await import("@/middleware");
    const token = await signIn(acc);
    const req = (path: string) => new NextRequest(`http://crm.test${path}`, { headers: { cookie: `lbe_session=${token}` } });
    const blocked = await middleware(req("/billing/payables"));
    expect(blocked.headers.get("location")).toBe("http://crm.test/forbidden");
    const exp = await middleware(req("/billing/export/payables"));
    expect(exp.headers.get("location")).toBe("http://crm.test/forbidden");
    const open = await middleware(req("/billing/receivables"));
    expect(open.headers.get("location")).toBeNull();
  });

  it("the payables export refuses on the server; the receivables export still downloads", async () => {
    await signIn(acc);
    const { GET: payables } = await import("@/app/(app)/billing/export/payables/route");
    await expect(payables(new Request("http://crm.test/billing/export/payables"))).rejects.toThrow("REDIRECT /forbidden");
    const { GET: receivables } = await import("@/app/(app)/billing/export/receivables/route");
    const res = await receivables(new Request("http://crm.test/billing/export/receivables"));
    expect(res.status).toBe(200);
  });

  it("the vendor payment action refuses without Payables or Payments; with Payments back it passes the check", async () => {
    await signIn(acc);
    const { recordVendorPayment } = await import("@/app/(app)/billing/actions");
    const { saveUserAccess } = await import("@/lib/user-access");
    const admin = await idOf("admin@lbe.demo");
    // also switch off Payments
    await t.db.update(users).set({ access: { billing: { areas: { payables: false, payments: false } } } }).where(eq(users.id, acc));
    await signIn(acc);
    await expect(recordVendorPayment(new FormData())).rejects.toThrow("You do not have permission");
    await saveUserAccess(t.db, admin, acc, { mode: "reset" });
    await signIn(acc);
    // past the permission check, the empty form fails validation and comes back as a flash message
    await expect(recordVendorPayment(new FormData())).rejects.toThrow(/REDIRECT \/billing\/payables\?err=/);
    expect(await scalar(t.client, "select count(*)::int from audit_log where action = 'access_change' and entity_id = $1", [acc])).toBe(2);
  });
});
