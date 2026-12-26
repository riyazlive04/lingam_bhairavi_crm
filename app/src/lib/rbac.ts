/** Role-based access control matrix. Maintainer: Sirah Digital. Edge-safe (no server imports). */
import type { Role } from "./constants";

export type Module =
  | "dashboard" | "quotations" | "followups" | "boq" | "orders" | "projects" | "expenses" | "purchases"
  | "items" | "vendors" | "customers" | "stock" | "refills" | "billing" | "agents" | "emails"
  | "meetings" | "settings" | "users" | "purchaseOrders" | "returns" | "amc" | "reports"
  | "leads" | "surveys" | "advisor" | "integrations" | "security";

type Access = { read: Role[]; write: Role[] };
const ALL: Role[] = ["admin", "sales", "purchase", "accounts", "engineer", "store", "operations", "coordinator"];
/** v10 (client, 26 Dec 2026): the site engineer does not get the item and price master, stock or AMC. */
const ALL_BUT_ENGINEER: Role[] = ALL.filter((r) => r !== "engineer");

export const ACCESS: Record<Module, Access> = {
  dashboard: { read: ALL, write: ["admin"] },
  // v5: operations writes here to approve 2 to 4% discounts (checked in code); coordinator only reads
  quotations: { read: ["admin", "sales", "accounts", "purchase", "operations", "coordinator"], write: ["admin", "sales", "operations"] },
  // v5: coordinator logs independent follow-ups
  followups: { read: ["admin", "sales", "operations", "coordinator"], write: ["admin", "sales", "operations", "coordinator"] },
  // v6: masters (BOQ templates, items, vendors) are edited only by full-access people by default; grant per user in Settings > Users
  boq: { read: ["admin", "sales", "purchase", "operations"], write: ["admin"] },
  orders: { read: ["admin", "sales", "purchase", "accounts", "store", "engineer", "operations"], write: ["admin", "sales", "store"] },
  projects: { read: ["admin", "sales", "accounts", "engineer", "purchase", "operations"], write: ["admin", "engineer"] },
  // everyone can submit expense vouchers; approval is restricted in code via canApproveExpenses
  expenses: { read: ALL, write: ALL },
  purchases: { read: ["admin", "purchase", "accounts", "store"], write: ["admin", "purchase", "accounts"] },
  // v6: purchase no longer edits the item and vendor masters by default (new items on a bill, BOQ and Tally imports still work)
  // v10: not the site engineer (client, 26 Dec 2026: "this should not be for him")
  items: { read: ALL_BUT_ENGINEER, write: ["admin"] },
  vendors: { read: ["admin", "purchase", "accounts"], write: ["admin"] },
  customers: { read: ["admin", "sales", "accounts", "engineer", "operations", "coordinator"], write: ["admin", "sales", "accounts"] },
  // v10: the site engineer no longer reads stock (the whole Buy section is off for him)
  stock: { read: ["admin", "store", "purchase", "sales", "operations"], write: ["admin", "store"] },
  refills: { read: ["admin", "sales", "engineer", "accounts", "operations"], write: ["admin", "sales", "engineer"] },
  billing: { read: ["admin", "accounts"], write: ["admin", "accounts"] },
  agents: { read: ALL, write: ["admin"] },
  emails: { read: ["admin", "accounts"], write: ["admin", "accounts"] },
  meetings: { read: ["admin", "sales", "operations"], write: ["admin"] },
  settings: { read: ["admin"], write: ["admin"] },
  users: { read: ["admin"], write: ["admin"] },
  // sales / operations see PO status only; rates and totals are gated by canSeeVendorRates
  purchaseOrders: { read: ["admin", "purchase", "accounts", "store", "sales", "operations"], write: ["admin", "purchase"] },
  // customer returns / credit notes and vendor returns / debit notes
  returns: { read: ["admin", "sales", "accounts", "store", "purchase", "operations"], write: ["admin", "sales", "accounts", "store", "purchase"] },
  // v7: coordinator reads AMC to keep the extinguisher registers (import and edit units, checked in amc/_lib/access)
  // v10: the engineer keeps this module only for service calls; AMC contracts, visits and training are off for the
  // role by default (ROLE_AREAS_OFF below)
  amc: { read: ["admin", "sales", "engineer", "accounts", "operations", "coordinator"], write: ["admin", "sales", "engineer"] },
  reports: { read: ["admin", "accounts"], write: ["admin"] },
  // v3: enquiries from walk-in, phone, Google, referral, branch, cold call. v5: coordinator verifies lost leads (checked in code)
  leads: { read: ["admin", "sales", "accounts", "operations", "coordinator"], write: ["admin", "sales", "operations", "coordinator"] },
  // v3: site survey + NBC recommender (rules table editing is admin-only, checked in code)
  surveys: { read: ["admin", "sales", "engineer", "operations"], write: ["admin", "sales", "engineer"] },
  // v3: purchase advisor (what to buy, from whom)
  advisor: { read: ["admin", "purchase", "store", "sales", "operations"], write: ["admin", "purchase"] },
  // v3: Tally sync
  integrations: { read: ["admin", "accounts"], write: ["admin", "accounts"] },
  // v3: daily security check results
  security: { read: ["admin"], write: ["admin"] },
};

/**
 * v6: per-user access. The role gives the defaults; the admin ticks or unticks Read and Write per module per user,
 * stored on users.access as only the ticks that differ. Write always implies read; no read means no write.
 */
/**
 * v8: areas inside a module (users.access[m].areas). An area can only narrow the module: it is on when the module is
 * readable and the area is not set to false. A missing area (and every value saved before areas existed) follows the
 * module. Only switched-off areas are stored, for example {"billing":{"areas":{"payables":false}}}.
 */
export type AccessTick = { read?: boolean; write?: boolean; areas?: Record<string, boolean> };
export type AccessOverrides = Partial<Record<Module, AccessTick>>;
/** a bare role (defaults only) or a signed-in user carrying their overrides */
export type Who = Role | { role: Role; access?: AccessOverrides | null } | null | undefined;

export const MODULES = Object.keys(ACCESS) as Module[];

/** Names shown on the Access screen and My account. */
export const MODULE_LABELS: Record<Module, string> = {
  dashboard: "Dashboard", leads: "Leads", followups: "Follow-ups", surveys: "Site surveys", quotations: "Quotations and BOQs",
  orders: "Customer orders", projects: "Projects", amc: "AMC and service calls", refills: "Refills", customers: "Customers",
  stock: "Stock", purchaseOrders: "Purchase orders", purchases: "Purchase invoices", returns: "Returns", advisor: "Purchase advisor",
  billing: "Billing and payments", expenses: "Expenses", reports: "Reports", items: "Items master", vendors: "Vendors master",
  boq: "BOQ templates master", agents: "Alerts and automation", emails: "Email inbox", meetings: "Meetings",
  integrations: "Tally and integrations", settings: "Settings and price controls", users: "Users", security: "Security checks",
};

export const roleCanRead = (role: Role | undefined, m: Module) => !!role && ACCESS[m].read.includes(role);
export const roleCanWrite = (role: Role | undefined, m: Module) => !!role && ACCESS[m].write.includes(role);

/** effective read/write for one module after the user's overrides */
export function effectiveAccess(who: Who, m: Module): { read: boolean; write: boolean } {
  const role = roleOf(who);
  if (!role) return { read: false, write: false };
  const t = typeof who === "object" && who ? who.access?.[m] : undefined;
  // an explicit "no read" switches the area off even if the role would write it
  if (t?.read === false && t.write !== true) return { read: false, write: false };
  const write = typeof t?.write === "boolean" ? t.write : roleCanWrite(role, m);
  const read = write || (typeof t?.read === "boolean" ? t.read : roleCanRead(role, m));
  return { read, write };
}

export const canRead = (who: Who, m: Module) => effectiveAccess(who, m).read;
export const canWrite = (who: Who, m: Module) => effectiveAccess(who, m).write;

// ---------------------------------------------------------------- areas inside a module (v8)

/**
 * paths: URL prefixes of the area ("/billing/payables" also covers "/billing/payables/..."). A path starting with "="
 * matches only exactly (the module's own start page). The longest matching prefix wins, so "/returns/vendor" beats
 * "/returns". Pages of a module that are in no area (for example the /billing overview) need only the module.
 */
export type AreaDef = { key: string; label: string; paths: readonly string[] };

/** The one place areas are defined. Modules with a single screen have none. */
export const AREAS = {
  dashboard: [
    { key: "roleDashboards", label: "Role dashboards", paths: ["/dashboard"] },
  ],
  quotations: [
    { key: "quotations", label: "Quotations", paths: ["/quotations"] },
    { key: "boqImport", label: "Import BOQ", paths: ["/boq-import"] },
  ],
  surveys: [
    { key: "visits", label: "Site visits", paths: ["/site-visits"] },
    { key: "surveys", label: "Site surveys and NBC", paths: ["/site-surveys"] },
  ],
  amc: [
    { key: "contracts", label: "AMC contracts", paths: ["/amc"] },
    { key: "serviceCalls", label: "Service calls", paths: ["/service-calls"] },
    // v8: fire fighting training and mock drill reports
    { key: "training", label: "Training reports", paths: ["/training-reports"] },
  ],
  returns: [
    { key: "customer", label: "Customer returns and credit notes", paths: ["/returns"] },
    { key: "vendor", label: "Vendor returns and debit notes", paths: ["/returns/vendor"] },
  ],
  billing: [
    { key: "invoices", label: "Invoices", paths: ["/billing/invoices", "/billing/export/invoices"] },
    // v8: proforma invoices raised after order acceptance (not tax invoices)
    { key: "proformas", label: "Proforma invoices", paths: ["/billing/proformas"] },
    { key: "receivables", label: "Receivables", paths: ["/billing/receivables", "/billing/export/receivables"] },
    { key: "payables", label: "Payables", paths: ["/billing/payables", "/billing/export/payables"] },
    { key: "payments", label: "Payments and receipts", paths: ["/billing/payments", "/billing/receipts"] },
    { key: "advances", label: "Advances", paths: ["/billing/advances"] },
    { key: "gst", label: "GST reports", paths: ["/billing/gst-reports", "/billing/export/gst-reports"] },
  ],
  reports: [
    { key: "profit", label: "Reports and profit", paths: ["/reports"] },
    { key: "owner", label: "Owner's report", paths: ["/reports/owner"] },
  ],
  settings: [
    { key: "company", label: "Company, pricing and evening report", paths: ["=/settings"] },
    { key: "priceControls", label: "Price controls", paths: ["/settings/price-controls"] },
    { key: "documents", label: "Documents", paths: ["/settings/documents"] },
    { key: "customers", label: "Customers and credit", paths: ["/settings/customers"] },
    { key: "imports", label: "Imports", paths: ["/settings/imports"] },
    { key: "system", label: "System", paths: ["/settings/system"] },
    { key: "audit", label: "Audit log", paths: ["/settings/audit"] },
  ],
} as const satisfies Partial<Record<Module, readonly AreaDef[]>>;

type AreaModule = keyof typeof AREAS;
/** Area keys of one module, for example AreaKey<"billing"> = "invoices" | "receivables" | ... */
export type AreaKey<M extends Module> = M extends AreaModule ? (typeof AREAS)[M][number]["key"] : never;

/** Areas of a module (empty when it has none). */
export const areasOf = (m: Module): readonly AreaDef[] => (AREAS as Partial<Record<Module, readonly AreaDef[]>>)[m] ?? [];

/**
 * v10: areas a role does not get by default, although it reads the module. The admin can still tick them for one
 * person in Settings > Users > Access (stored as areas: { key: true }). Client, 26 Dec 2026: the site engineer keeps
 * service calls but not AMC contracts and visits, nor training reports.
 */
export const ROLE_AREAS_OFF: Partial<Record<Role, Partial<Record<Module, readonly string[]>>>> = {
  engineer: { amc: ["contracts", "training"] },
};
/** Whether the role's defaults give this area (true unless ROLE_AREAS_OFF lists it). */
export const roleAreaOn = (role: Role, m: Module, area: string) => !ROLE_AREAS_OFF[role]?.[m]?.includes(area);

/** The area tick alone: the user's override when set, else the role default (on unless ROLE_AREAS_OFF lists it). */
function areaTicked(who: Who, m: Module, area: string): boolean {
  const t = typeof who === "object" && who ? who.access?.[m] : undefined;
  const v = t?.areas?.[area];
  if (typeof v === "boolean") return v;
  const role = roleOf(who);
  return !role || roleAreaOn(role, m, area);
}

/** Read access to one area: the module is readable and the area is not switched off. */
export function canReadArea<M extends Module>(who: Who, m: M, area: AreaKey<M>): boolean {
  return canRead(who, m) && areaTicked(who, m, area);
}
/** Write access to one area: the module is writable and the area is not switched off. */
export function canWriteArea<M extends Module>(who: Who, m: M, area: AreaKey<M>): boolean {
  return canWrite(who, m) && areaTicked(who, m, area);
}

/** Every area of a module with whether the user has it (read level). */
export function effectiveAreas(who: Who, m: Module): Record<string, boolean> {
  const read = canRead(who, m);
  return Object.fromEntries(areasOf(m).map((a) => [a.key, read && areaTicked(who, m, a.key)]));
}

/** Which area of module m a path belongs to (longest prefix wins), or null when it is a module-level page. */
export function areaForPath(m: Module, path: string): string | null {
  let best: { key: string; len: number } | null = null;
  for (const a of areasOf(m)) for (const p of a.paths) {
    const exact = p.startsWith("=");
    const base = exact ? p.slice(1) : p;
    const hit = exact ? path === base : path === base || path.startsWith(base + "/");
    if (hit && (!best || base.length > best.len)) best = { key: a.key, len: base.length };
  }
  return best?.key ?? null;
}

/** Read access to a path inside module m, area included (used by the middleware, nav and cards). */
export function canReadPath(who: Who, m: Module, path: string): boolean {
  if (!canRead(who, m)) return false;
  const area = areaForPath(m, path.split(/[?#]/)[0]);
  return area == null || areaTicked(who, m, area);
}

/**
 * Whether a link may be shown to this user: module and area of the URL, query string ignored. Links outside any module
 * (help, account, technical BOQs with their own check) are left to their page.
 */
export function canOpen(who: Who, href: string): boolean {
  const path = href.split(/[?#]/)[0];
  if (path === "/tech-boq" || path.startsWith("/tech-boq/")) return canReadTechBoq(who);
  const m = moduleForPath(path);
  return m == null ? !!roleOf(who) : canReadPath(who, m, path);
}

/** Want shape from the Access editor: module ticks plus every area of the module (unticked = off). */
export type WantTicks = Partial<Record<Module, { read: boolean; write: boolean; areas?: Record<string, boolean> }>>;

/**
 * Keeps only valid ticks that differ from the role defaults, so a role change still moves the rest.
 * Areas are stored only when the module is readable and an area differs from the role default (usually an area
 * switched off; v10 also an area the role does not get by default switched on); all areas off switches the module off.
 */
export function normaliseOverrides(role: Role, want: WantTicks): AccessOverrides | null {
  const out: AccessOverrides = {};
  for (const m of MODULES) {
    const w = want[m];
    if (!w) continue;
    let write = !!w.write;
    let read = write || !!w.read;
    const defs = areasOf(m);
    const off = read && w.areas ? defs.filter((a) => w.areas![a.key] === false).map((a) => a.key) : [];
    if (defs.length && off.length === defs.length) { read = false; write = false; }
    const t: AccessTick = {};
    if (read !== roleCanRead(role, m)) t.read = read;
    if (write !== roleCanWrite(role, m)) t.write = write;
    if (read && w.areas) {
      const diff = defs.filter((a) => (w.areas![a.key] !== false) !== roleAreaOn(role, m, a.key));
      if (diff.length) t.areas = Object.fromEntries(diff.map((a) => [a.key, w.areas![a.key] !== false]));
    }
    if (Object.keys(t).length) out[m] = t;
  }
  return Object.keys(out).length ? out : null;
}

/** Reads overrides from untrusted JSON (DB row or token), dropping anything that is not a known module tick or area. */
export function parseOverrides(v: unknown): AccessOverrides | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const out: AccessOverrides = {};
  for (const [k, t] of Object.entries(v as Record<string, unknown>)) {
    if (!(k in ACCESS) || !t || typeof t !== "object") continue;
    const tick: AccessTick = {};
    const r = (t as AccessTick).read, w = (t as AccessTick).write, a = (t as AccessTick).areas;
    if (typeof r === "boolean") tick.read = r;
    if (typeof w === "boolean") tick.write = w;
    if (a && typeof a === "object" && !Array.isArray(a)) {
      const known = new Set(areasOf(k as Module).map((x) => x.key));
      const areas = Object.fromEntries(Object.entries(a).filter(([ak, av]) => known.has(ak) && typeof av === "boolean"));
      if (Object.keys(areas).length) tick.areas = areas as Record<string, boolean>;
    }
    if (Object.keys(tick).length) out[k as Module] = tick;
  }
  return Object.keys(out).length ? out : null;
}

/** Modules the admin may never untick on their own account (they would lock themselves out of this screen). */
export const SELF_LOCKED: Module[] = ["settings", "users"];

/**
 * Access presets the admin can apply in one click, then fine-tune.
 * BDO (marketing): customers, quotations and customer orders (to punch POs), stock quantity read only,
 * no masters, no reports; selling prices only (buying cost stays hidden because the role is sales).
 */
export const ACCESS_PRESETS: { key: string; label: string; role: Role; description: string; modules: Partial<Record<Module, "read" | "write">> }[] = [
  {
    key: "bdo",
    label: "BDO (marketing)",
    role: "sales",
    description: "Customers, leads, follow-ups, quotations and customer orders. Stock quantity read only. No masters, no reports, selling prices only.",
    modules: {
      dashboard: "read", customers: "write", leads: "write", followups: "write", quotations: "write", orders: "write",
      stock: "read", expenses: "write", agents: "read",
    },
  },
];

/** The full tick set a preset gives (every module listed, so unlisted modules are switched off). */
export function presetTicks(key: string): Partial<Record<Module, { read: boolean; write: boolean }>> | null {
  const p = ACCESS_PRESETS.find((x) => x.key === key);
  if (!p) return null;
  const out: Partial<Record<Module, { read: boolean; write: boolean }>> = {};
  for (const m of MODULES) {
    const lvl = p.modules[m];
    out[m] = { read: !!lvl, write: lvl === "write" };
  }
  return out;
}
export const roleOf = (who: Who): Role | undefined => (!who ? undefined : typeof who === "string" ? who : who.role);
export const canApproveExpenses = (role: Role | undefined) => role === "admin" || role === "accounts";
/**
 * v9 (owner, 23 Dec 2026): HSN code and GST % on the item master. Anyone who writes items, and Accounts (who fill
 * the HSN codes for GST) even without items write. Accounts change only these two fields (items/actions updateItemTax).
 */
export const canEditItemHsn = (who: Who) => canWrite(who, "items") || (roleOf(who) === "accounts" && canRead(who, "items"));

/**
 * Cost visibility (v5, Quotation Reference Pack). Three separate questions:
 * - canSeeBuyingCost: our cost price, markup %, margin, estimate and profit. Admin and accounts only.
 * - canSeeVendorRates: what vendors charge us, needed to buy (POs, purchase history, vendors, advisor, stock value).
 *   Admin, accounts and purchase.
 * - canSeeSellingValues: quoted, contract and pipeline values. Everyone except site engineer and store.
 * Each page must also enforce these on the server (actions, exports), not only hide columns.
 */
export const canSeeBuyingCost = (role: Role | undefined) => role === "admin" || role === "accounts";
export const canSeeVendorRates = (role: Role | undefined) => role === "admin" || role === "accounts" || role === "purchase";
export const canSeeSellingValues = (role: Role | undefined) =>
  role === "admin" || role === "accounts" || role === "sales" || role === "operations" || role === "purchase" || role === "coordinator";
/**
 * Store writes orders (deliveries, line status) but only Sales and the Owner create, close, cancel or reopen them.
 * Also keeps Store off the New order page, which shows won quotation values and selling rates.
 */
export const canCreateOrders = (role: Role | undefined) => role === "admin" || role === "sales";
/** Which discount tier a role may approve on its own (limits live in settings pricing.discountTiers). */
export const discountTierFor = (role: Role | undefined): "owner" | "operations" | "sales" | null =>
  role === "admin" ? "owner" : role === "operations" ? "operations" : role === "sales" ? "sales" : null;
/** v5: independent follow-up and lost-lead / lost-quote verification. Sales never verifies its own loss. */
export const canVerifyLost = (role: Role | undefined) => role === "admin" || role === "coordinator" || role === "operations";
/**
 * v5: technical BOQ (spec to confirm). The site engineer approves it but must not see selling values
 * (canSeeSellingValues), so engineers get the price-free /tech-boq pages instead of quotations read access.
 */
export const canApproveTechBoq = (role: Role | undefined) => role === "admin" || role === "engineer";
export const canReadTechBoq = (who: Who) => canRead(who, "quotations") || roleOf(who) === "engineer";

/** v6 site visits (REQ-092): Sales, Operations and the Owner assign visits to site engineers. */
export const canAssignVisits = (role: Role | undefined) => role === "admin" || role === "sales" || role === "operations";
/** v6 fitting: the engineer (and the Owner) records fitted quantities on a project; others with project access only read. */
export const canRecordFitting = (role: Role | undefined) => role === "admin" || role === "engineer";

/** URL prefix → module (used by middleware & nav). */
export const ROUTE_MODULES: [string, Module][] = [
  ["/quotations", "quotations"], ["/follow-ups", "followups"], ["/boq-templates", "boq"], ["/orders", "orders"],
  ["/projects", "projects"], ["/expenses", "expenses"], ["/purchases", "purchases"], ["/items", "items"],
  ["/vendors", "vendors"], ["/customers", "customers"], ["/stock", "stock"], ["/refills", "refills"],
  ["/billing", "billing"], ["/agents", "agents"], ["/alerts", "agents"], ["/emails", "emails"],
  ["/settings", "settings"], ["/dashboard", "dashboard"], ["/tasks", "dashboard"], // role dashboards and team tasks (/dashboard/role): everyone's own, never under /reports
  ["/purchase-orders", "purchaseOrders"], ["/returns", "returns"], ["/amc", "amc"], ["/service-calls", "amc"], ["/training-reports", "amc"], ["/reports", "reports"],
  ["/boq-import", "quotations"],
  ["/leads", "leads"], ["/site-surveys", "surveys"], ["/site-visits", "surveys"], ["/purchase-advisor", "advisor"], ["/integrations", "integrations"], ["/security", "security"],
];
export function moduleForPath(path: string): Module | null {
  for (const [p, m] of ROUTE_MODULES) if (path === p || path.startsWith(p + "/")) return m;
  return path === "/" ? "dashboard" : null;
}

/**
 * The href when the user may open it (route module read access, per-user overrides included), else undefined.
 * Used to make summary and KPI cards clickable only for people who can see the target list.
 * @example <Stat label="Customers" value={n} href={hrefIfReadable(user, "/customers")} />
 */
export function hrefIfReadable(who: Who, href: string): string | undefined {
  // module and area of the target (per-user ticks), same rule as menus and Home links
  return canOpen(who, href) ? href : undefined;
}
