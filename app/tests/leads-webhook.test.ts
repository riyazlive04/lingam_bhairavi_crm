/** Enquiry webhook: payload rules, saving a lead without a session, and the bearer-secret gate. Maintainer: Sirah Digital. */
import { beforeAll, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { z } from "zod";

vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
process.env.PGLITE_DIR = "memory://";
process.env.LEADS_WEBHOOK_SECRET = "test-secret-0123456789";

const { getDb } = await import("@/db");
const { leads } = await import("@/db/schema");
const { WebhookLeadInput, captureLead } = await import("@/app/(app)/leads/_lib/capture");
const { UserError } = await import("@/app/(app)/projects/_lib/forms");
const { POST } = await import("@/app/api/leads/webhook/route");
const { NextRequest } = await import("next/server");

type DB = Awaited<ReturnType<typeof getDb>>;
let db: DB;
beforeAll(async () => { db = await getDb(); });

describe("WebhookLeadInput", () => {
  it("defaults source to website and interest to product", () => {
    const d = WebhookLeadInput.parse({ name: "Ravi", phone: "98400 12345" });
    expect(d.source).toBe("website");
    expect(d.interest).toBe("product");
  });
  it("treats an outside lead as an enquiry unless told otherwise", () => {
    expect(WebhookLeadInput.parse({ name: "Ravi", phone: "98400 12345" }).leadType).toBe("enquiry");
    expect(WebhookLeadInput.parse({ name: "Ravi", phone: "98400 12345", leadType: "introduction" }).leadType).toBe("introduction");
    expect(() => WebhookLeadInput.parse({ name: "Ravi", phone: "98400 12345", leadType: "cold" })).toThrow(z.ZodError);
  });
  it("drops owner, customer and follow-up fields an outside system must not set", () => {
    const d = WebhookLeadInput.parse({ name: "Ravi", phone: "9840012345", ownerId: 1, customerId: 2, nextFollowUpDate: "2026-12-10", leadOfId: 3 });
    expect(d).not.toHaveProperty("ownerId");
    expect(d).not.toHaveProperty("leadOfId");
    expect(d).not.toHaveProperty("customerId");
    expect(d).not.toHaveProperty("nextFollowUpDate");
  });
  it("rejects an unknown source", () => {
    expect(() => WebhookLeadInput.parse({ name: "Ravi", phone: "9840012345", source: "instagram" })).toThrow(z.ZodError);
  });
});

describe("captureLead", () => {
  it("saves a new lead with a lead number and no creator", async () => {
    const r = await captureLead(db, { name: "Kavya Textiles", phone: "9840012345", city: "Hosur", requirement: "Hydrant for new shed" }, "test");
    expect(r.number).toMatch(/^LBE\/LD\/\d{4}-\d{2}\/\d{4}$/);
    const [row] = await db.select().from(leads).where(eq(leads.id, r.id));
    expect(row).toMatchObject({ name: "Kavya Textiles", source: "website", interest: "product", status: "new", createdBy: null, city: "Hosur", ownerId: null });
  });
  it("needs a phone or an email", async () => {
    await expect(captureLead(db, { name: "No Contact" }, "test")).rejects.toThrow(UserError);
  });
  it("rejects a bad email", async () => {
    await expect(captureLead(db, { name: "Bad Mail", email: "not-an-email" }, "test")).rejects.toThrow(z.ZodError);
  });
});

describe("POST /api/leads/webhook", () => {
  const post = (body: unknown, auth?: string, type = "application/json") => POST(new NextRequest("http://localhost/api/leads/webhook", {
    method: "POST",
    headers: { "content-type": type, ...(auth ? { authorization: auth } : {}) },
    body: typeof body === "string" ? body : JSON.stringify(body),
  }));

  it("refuses a missing or wrong secret", async () => {
    expect((await post({ name: "X", phone: "9840012345" })).status).toBe(401);
    expect((await post({ name: "X", phone: "9840012345" }, "Bearer wrong")).status).toBe(401);
  });
  it("creates the lead with the right secret", async () => {
    const res = await post({ name: "Web Enquiry", email: "buyer@example.com", interest: "service" }, "Bearer test-secret-0123456789");
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.ok).toBe(true);
    const [row] = await db.select().from(leads).where(eq(leads.id, body.id));
    expect(row).toMatchObject({ name: "Web Enquiry", email: "buyer@example.com", interest: "service", source: "website" });
  });
  it("accepts a form-encoded body", async () => {
    const res = await post("name=Form+Lead&phone=9840055555", "Bearer test-secret-0123456789", "application/x-www-form-urlencoded");
    expect(res.status).toBe(201);
  });
  it("answers 400 with a readable message for a bad payload", async () => {
    const res = await post({ name: "Nobody" }, "Bearer test-secret-0123456789");
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/phone number or an email/);
  });
  it("answers 400 for a body that is not JSON", async () => {
    const res = await post("{not json", "Bearer test-secret-0123456789");
    expect(res.status).toBe(400);
  });
});
