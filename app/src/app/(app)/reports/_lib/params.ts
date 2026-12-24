import { fyBounds, isFyLabel, last12Months, type OrderSort } from "@/lib/reports";
import { EXPENSE_CATEGORIES, PROJECT_STATUSES, SYSTEMS } from "@/lib/constants";
import { COST_TARGET_KINDS, type CostTargetKind } from "@/lib/expense-targets";

export const REPORT_TABS = {
  pnl: "Monthly P&L",
  orders: "Order profit",
  projects: "Project profit",
  customers: "Customer profit",
  items: "Item margins",
  quoted: "Quoted vs actual",
  losses: "Lost business",
  leads: "Leads by employee",
  expenses: "Expenses by cost",
  salespeople: "By salesperson",
  groups: "Sales by item group",
} as const;
export type ReportTab = keyof typeof REPORT_TABS;

export type ReportSP = {
  tab?: string; fy?: string; q?: string; kind?: string; sort?: string; status?: string; system?: string; flagged?: string;
  /** expenses tab: own date range (overrides the period), cost target kind and category */
  from?: string; to?: string; target?: string; category?: string;
  /** v9: salesperson filter: a user id or "none" (not set) */
  sp?: string;
  /** item group tab: one customer, and the group opened to its items */
  customer?: string; group?: string;
};

/** Tabs that can be filtered by salesperson. */
export const SALESPERSON_TABS: readonly ReportTab[] = ["pnl", "orders", "losses", "leads", "expenses", "salespeople", "groups"];

const ISO = /^\d{4}-\d{2}-\d{2}$/;

const SORTS: OrderSort[] = ["margin_asc", "margin_desc", "profit_desc", "revenue_desc", "date_desc"];

/** Normalise the query string shared by the page and the Excel export. */
export function parseReportParams(sp: ReportSP, today: string) {
  const tab: ReportTab = sp.tab && sp.tab in REPORT_TABS ? (sp.tab as ReportTab) : "pnl";
  // P&L defaults to the last 12 months; the order list defaults to all time
  const fyDefault = tab === "pnl" ? "last12" : "all";
  // "all" is not offered for the P&L (it is a monthly view), so it falls back to the last 12 months there
  const fy = sp.fy === "last12" || (sp.fy === "all" && tab !== "pnl") || isFyLabel(sp.fy) ? sp.fy : fyDefault;
  const range = fy === "last12" ? last12Months(today) : fy === "all" ? null : fyBounds(fy);
  return {
    tab,
    fy,
    range,
    q: sp.q?.trim().slice(0, 80) || undefined,
    kind: sp.kind === "supply" ? ("supply" as const) : sp.kind === "project" ? ("project" as const) : undefined,
    sort: SORTS.includes(sp.sort as OrderSort) ? (sp.sort as OrderSort) : "margin_asc",
    status: sp.status && (PROJECT_STATUSES as readonly string[]).includes(sp.status) ? sp.status : undefined,
    system: sp.system && sp.system in SYSTEMS ? sp.system : undefined,
    flagged: sp.flagged === "1",
    from: sp.from && ISO.test(sp.from) ? sp.from : undefined,
    to: sp.to && ISO.test(sp.to) ? sp.to : undefined,
    target: (COST_TARGET_KINDS as readonly string[]).includes(sp.target ?? "") ? (sp.target as CostTargetKind) : undefined,
    category: sp.category && sp.category in EXPENSE_CATEGORIES ? sp.category : undefined,
    customerId: /^\d+$/.test(sp.customer ?? "") && Number(sp.customer) > 0 ? Number(sp.customer) : undefined,
    group: sp.group?.trim().slice(0, 120) || undefined,
    salesperson: sp.sp === "none" ? ("none" as const) : /^\d+$/.test(sp.sp ?? "") && Number(sp.sp) > 0 ? Number(sp.sp) : undefined,
  };
}
export type ReportParams = ReturnType<typeof parseReportParams>;

export function periodLabel(fy: string) {
  return fy === "last12" ? "Last 12 months" : fy === "all" ? "All time" : `FY ${fy} (Apr to Mar)`;
}

/** Expenses tab: the typed dates win over the period; either end may be open. */
export function expenseRange(p: ReportParams): { from?: string; to?: string } {
  return p.from || p.to ? { from: p.from, to: p.to } : { from: p.range?.from, to: p.range?.to };
}
