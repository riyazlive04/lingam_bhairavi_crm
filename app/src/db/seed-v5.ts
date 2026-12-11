/**
 * Version 5 seeds (Quotation Reference Pack, Dec 2026). Maintainer: Sirah Digital.
 * - seedV5Reference: price categories from the pack and the v5 pricing / company setting defaults. Idempotent,
 *   never overwrites a value the owner has already set.
 * - seedV5DemoUsers: the operations and coordinator demo logins, for demo databases only. Idempotent.
 */
import { hashSync } from "bcryptjs";
import { inArray } from "drizzle-orm";
import type { DB } from "./index";
import * as s from "./schema";

/** The pack's category table: default markup % and floor markup % over landed cost. */
export const PRICE_CATEGORIES: { name: string; markupPct: number; floorMarkupPct: number }[] = [
  { name: "MS/GI pipes", markupPct: 15, floorMarkupPct: 8 },
  { name: "Elbows, tees, reducers", markupPct: 30, floorMarkupPct: 18 },
  { name: "Flanges/couplings; hydrant valves", markupPct: 25, floorMarkupPct: 15 },
  { name: "Hose reels; hose boxes; brigade inlet", markupPct: 30, floorMarkupPct: 18 },
  { name: "RRL hoses; butterfly/NRV valves", markupPct: 25, floorMarkupPct: 15 },
  { name: "Branch pipes/nozzles; control panels", markupPct: 30, floorMarkupPct: 20 },
  { name: "Main/diesel fire pumps", markupPct: 18, floorMarkupPct: 10 },
  { name: "Jockey pumps", markupPct: 25, floorMarkupPct: 15 },
  { name: "Gauges and switches", markupPct: 35, floorMarkupPct: 20 },
  { name: "Bolts, gaskets, supports, consumables", markupPct: 35, floorMarkupPct: 25 },
  { name: "Installation and fabrication", markupPct: 45, floorMarkupPct: 30 },
  { name: "Testing and commissioning", markupPct: 50, floorMarkupPct: 30 },
  { name: "Engineering and consultancy", markupPct: 60, floorMarkupPct: 40 },
];

/** v5 keys merged into settings "pricing" when missing. */
export const V5_PRICING_DEFAULTS = {
  discountTiers: { sales: 2, operations: 4, owner: 6 },
  salesDiscountEnabled: true,
  targetMarginPct: 12,
  defaultFixedOverhead: 0,
};
/** v5 keys merged into settings "company" when missing. */
export const V5_COMPANY_DEFAULTS = { brand: "Chakraa Fire", centralContact: "" };

export const V5_DEMO_USERS = [
  { name: "Vignesh R (Operations)", email: "operations@lbe.demo", role: "operations", phone: "+91 9442000108" },
  { name: "Deepa M (Coordinator)", email: "coordinator@lbe.demo", role: "coordinator", phone: "+91 9442000109" },
] as const;

async function mergeSetting(db: DB, key: string, defaults: Record<string, unknown>) {
  const [row] = await db.select().from(s.settings).where(inArray(s.settings.key, [key]));
  const cur = row?.value && typeof row.value === "object" ? (row.value as Record<string, unknown>) : {};
  const missing = Object.fromEntries(Object.entries(defaults).filter(([k]) => !(k in cur)));
  if (row && Object.keys(missing).length === 0) return;
  const value = { ...cur, ...missing };
  await db.insert(s.settings).values({ key, value }).onConflictDoUpdate({ target: s.settings.key, set: { value } });
}

export async function seedV5Reference(db: DB): Promise<void> {
  await db.insert(s.priceCategories)
    .values(PRICE_CATEGORIES.map((c, i) => ({ ...c, sortOrder: i + 1 })))
    .onConflictDoNothing();
  await mergeSetting(db, "pricing", V5_PRICING_DEFAULTS);
  await mergeSetting(db, "company", V5_COMPANY_DEFAULTS);
}

/** Adds the two v5 demo logins (password Demo@123) when their emails are not taken. Demo databases only. */
export async function seedV5DemoUsers(db: DB): Promise<void> {
  const have = new Set((await db.select({ email: s.users.email }).from(s.users)
    .where(inArray(s.users.email, V5_DEMO_USERS.map((u) => u.email)))).map((r) => r.email));
  const add = V5_DEMO_USERS.filter((u) => !have.has(u.email));
  if (!add.length) return;
  const passwordHash = hashSync("Demo@123", 10);
  await db.insert(s.users).values(add.map((u) => ({ ...u, passwordHash }))).onConflictDoNothing();
}
