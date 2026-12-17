/**
 * Cost targets of an expense voucher (meeting 17 Dec 2026: "expense vouchers should be captured on the cost").
 * Maintainer: Sirah Digital.
 *
 * Each allocation row of a voucher goes to exactly one target, or to office / general overhead:
 *   project       project costing sheet and project margin (business rule 5)
 *   order         an order WITHOUT a project (supply order): order P&L
 *   amc           an AMC contract: contract profitability
 *   service_call  a service call: its cost against what it was billed. A call under an AMC contract also rolls up
 *                 into that contract's profitability (shown as its own line, never added twice).
 *   overhead      no target: office and general overhead, only in the business P&L
 *
 * One rule against double counting: an order that belongs to a project is never a target. The voucher is booked to
 * the project (the form offers the project, the server moves it there), because project costing already counts it.
 * Only approved vouchers count as cost; pending ones are shown as pending.
 *
 * Pure functions only (no database), unit tested in tests/unit/expense-targets.test.ts.
 */

export const COST_TARGET_KINDS = ["project", "order", "amc", "service_call", "overhead"] as const;
export type CostTargetKind = (typeof COST_TARGET_KINDS)[number];
export type CostTarget = { kind: "overhead" } | { kind: Exclude<CostTargetKind, "overhead">; id: number };

export const COST_TARGET_LABEL: Record<CostTargetKind, string> = {
  project: "Project",
  order: "Order",
  amc: "AMC contract",
  service_call: "Service call",
  overhead: "Office / general overhead",
};

const PREFIX: Record<Exclude<CostTargetKind, "overhead">, string> = { project: "p", order: "o", amc: "a", service_call: "s" };
const BY_PREFIX: Record<string, Exclude<CostTargetKind, "overhead">> = { p: "project", o: "order", a: "amc", s: "service_call" };

/** Form key of a target: "p:12", "o:3", "a:5", "s:9" or "overhead". */
export function targetKey(t: CostTarget): string {
  return t.kind === "overhead" ? "overhead" : `${PREFIX[t.kind]}:${t.id}`;
}

/** Reads a form key back; null when it is not a valid key. */
export function parseTargetKey(key: string | null | undefined): CostTarget | null {
  const k = String(key ?? "").trim();
  if (k === "overhead") return { kind: "overhead" };
  const m = /^([poas]):(\d{1,9})$/.exec(k);
  if (!m) return null;
  const id = Number(m[2]);
  return id > 0 ? { kind: BY_PREFIX[m[1]], id } : null;
}

export type AllocationColumns = { projectId: number | null; orderId: number | null; amcContractId: number | null; serviceCallId: number | null };

/** The expense_allocations columns for a target: at most one is set. */
export function allocationColumns(t: CostTarget): AllocationColumns {
  return {
    projectId: t.kind === "project" ? t.id : null,
    orderId: t.kind === "order" ? t.id : null,
    amcContractId: t.kind === "amc" ? t.id : null,
    serviceCallId: t.kind === "service_call" ? t.id : null,
  };
}

/** The target of a stored allocation row. A row with more than one column set is treated by its first one. */
export function targetOfRow(r: Partial<AllocationColumns>): CostTarget {
  if (r.projectId) return { kind: "project", id: r.projectId };
  if (r.orderId) return { kind: "order", id: r.orderId };
  if (r.amcContractId) return { kind: "amc", id: r.amcContractId };
  if (r.serviceCallId) return { kind: "service_call", id: r.serviceCallId };
  return { kind: "overhead" };
}

/** Link to the record a target points at (overhead has none). */
export function targetHref(t: CostTarget): string | null {
  switch (t.kind) {
    case "project": return `/projects/${t.id}`;
    case "order": return `/orders/${t.id}`;
    case "amc": return `/amc/${t.id}`;
    case "service_call": return `/service-calls/${t.id}`;
    default: return null;
  }
}

/** Query string that opens the expense form pre-filled with a target. */
export function newExpenseHref(t: CostTarget): string {
  const k = targetKey(t);
  return `/expenses/new?target=${encodeURIComponent(k)}`;
}

/** Same target twice on one voucher? (overhead counts as one target too) */
export function hasDuplicateTargets(keys: string[]): boolean {
  return new Set(keys).size !== keys.length;
}

/** Approved cost and pending amount for one target (pending is shown, never counted). */
export type TargetExpense = { approved: number; pending: number };

/** Profit on a record after its approved expenses. */
export function profitAfterExpenses(revenue: number, otherCost: number, expenses: number) {
  const r = Number(revenue) || 0;
  const cost = Math.round(((Number(otherCost) || 0) + (Number(expenses) || 0)) * 100) / 100;
  const profit = Math.round((r - cost) * 100) / 100;
  return { revenue: r, cost, profit, marginPct: r > 0 ? Math.round((profit / r) * 10000) / 100 : 0 };
}
