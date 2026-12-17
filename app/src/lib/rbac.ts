/** Role-based access control matrix. Maintainer: Sirah Digital. Edge-safe (no server imports). */
import type { Role } from "./constants";

export type Module =
  | "dashboard" | "quotations" | "followups" | "boq" | "orders" | "projects" | "expenses" | "purchases"
  | "items" | "vendors" | "customers" | "stock" | "refills" | "billing" | "agents" | "emails"
  | "meetings" | "settings" | "users" | "purchaseOrders" | "returns" | "amc" | "reports"
  | "leads" | "surveys" | "advisor" | "integrations" | "security";

type Access = { read: Role[]; write: Role[] };
const ALL: Role[] = ["admin", "sales", "purchase", "accounts", "engineer", "store", "operations", "coordinator"];

export const ACCESS: Record<Module, Access> = {
  dashboard: { read: ALL, write: ["admin"] },
  // v5: operations writes here to approve 2 to 4% discounts (checked in code); coordinator only reads
  quotations: { read: ["admin", "sales", "accounts", "purchase", "operations", "coordinator"], write: ["admin", "sales", "operations"] },
  // v5: coordinator logs independent follow-ups
  followups: { read: ["admin", "sales", "operations", "coordinator"], write: ["admin", "sales", "operations", "coordinator"] },
  boq: { read: ["admin", "sales", "purchase", "operations"], write: ["admin", "sales"] },
  orders: { read: ["admin", "sales", "purchase", "accounts", "store", "engineer", "operations"], write: ["admin", "sales", "store"] },
  projects: { read: ["admin", "sales", "accounts", "engineer", "purchase", "operations"], write: ["admin", "engineer"] },
  // everyone can submit expense vouchers; approval is restricted in code via canApproveExpenses
  expenses: { read: ALL, write: ALL },
  purchases: { read: ["admin", "purchase", "accounts", "store"], write: ["admin", "purchase", "accounts"] },
  items: { read: ALL, write: ["admin", "purchase"] },
  vendors: { read: ["admin", "purchase", "accounts"], write: ["admin", "purchase"] },
  customers: { read: ["admin", "sales", "accounts", "engineer", "operations", "coordinator"], write: ["admin", "sales", "accounts"] },
  stock: { read: ["admin", "store", "purchase", "engineer", "sales", "operations"], write: ["admin", "store"] },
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
  amc: { read: ["admin", "sales", "engineer", "accounts", "operations"], write: ["admin", "sales", "engineer"] },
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

export const canRead = (role: Role | undefined, m: Module) => !!role && ACCESS[m].read.includes(role);
export const canWrite = (role: Role | undefined, m: Module) => !!role && ACCESS[m].write.includes(role);
export const canApproveExpenses = (role: Role | undefined) => role === "admin" || role === "accounts";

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
export const canReadTechBoq = (role: Role | undefined) => canRead(role, "quotations") || role === "engineer";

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
  ["/settings", "settings"],
  ["/purchase-orders", "purchaseOrders"], ["/returns", "returns"], ["/amc", "amc"], ["/service-calls", "amc"], ["/reports", "reports"],
  ["/boq-import", "quotations"],
  ["/leads", "leads"], ["/site-surveys", "surveys"], ["/site-visits", "surveys"], ["/purchase-advisor", "advisor"], ["/integrations", "integrations"], ["/security", "security"],
];
export function moduleForPath(path: string): Module | null {
  for (const [p, m] of ROUTE_MODULES) if (path === p || path.startsWith(p + "/")) return m;
  return path === "/" ? "dashboard" : null;
}
