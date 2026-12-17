/**
 * Database side of expense cost targets (see ./expense-targets for the rules). Maintainer: Sirah Digital.
 */
import "server-only";
import { and, desc, eq, inArray, isNull, ne, notInArray, or, sql, type SQL } from "drizzle-orm";
import { orderSp, projectSp, spMatch, type SpValue } from "./salesperson-reports";
import type { DB } from "@/db";
import { amcContracts, customers, expenseAllocations, expenses, projects, salesOrders, serviceCalls } from "@/db/schema";
import type { CompanyKey } from "./companies";
import { round2 } from "./format";
import {
  allocationColumns, hasDuplicateTargets, targetKey, targetOfRow, type AllocationColumns, type CostTarget, type CostTargetKind, type TargetExpense,
} from "./expense-targets";

export class TargetError extends Error {}

export type TargetOption = { key: string; kind: CostTargetKind; label: string };

const RUNNING_PROJECT = ["planning", "active", "on_hold"];

/** Every target offered on the expense form for one company (newest first within each kind). */
export async function bookableTargets(db: DB, company?: CompanyKey): Promise<TargetOption[]> {
  const co = (col: Parameters<typeof eq>[0]) => (company ? eq(col, company) : undefined);
  const [ps, os, ks, cs] = await Promise.all([
    db.select({ id: projects.id, code: projects.code, name: projects.name }).from(projects)
      .where(and(inArray(projects.status, RUNNING_PROJECT), co(projects.company))).orderBy(projects.code),
    // orders with a project are booked to the project, so only supply orders are offered
    db.select({ id: salesOrders.id, number: salesOrders.number, customer: customers.name, po: salesOrders.customerPoNumber }).from(salesOrders)
      .innerJoin(customers, eq(customers.id, salesOrders.customerId))
      .where(and(isNull(salesOrders.projectId), ne(salesOrders.status, "cancelled"), co(salesOrders.company))).orderBy(desc(salesOrders.id)).limit(300),
    db.select({ id: amcContracts.id, number: amcContracts.number, customer: customers.name }).from(amcContracts)
      .innerJoin(customers, eq(customers.id, amcContracts.customerId))
      .where(and(notInArray(amcContracts.status, ["cancelled"]), co(amcContracts.company))).orderBy(desc(amcContracts.id)).limit(300),
    db.select({ id: serviceCalls.id, number: serviceCalls.number, customer: customers.name }).from(serviceCalls)
      .innerJoin(customers, eq(customers.id, serviceCalls.customerId))
      .where(co(serviceCalls.company)).orderBy(desc(serviceCalls.id)).limit(300),
  ]);
  return [
    ...ps.map((p) => ({ key: targetKey({ kind: "project", id: p.id }), kind: "project" as const, label: `Project ${p.code} · ${p.name}` })),
    ...os.map((o) => ({ key: targetKey({ kind: "order", id: o.id }), kind: "order" as const, label: `Order ${o.number} · ${o.customer}${o.po ? ` · PO ${o.po}` : ""}` })),
    ...ks.map((k) => ({ key: targetKey({ kind: "amc", id: k.id }), kind: "amc" as const, label: `AMC ${k.number} · ${k.customer}` })),
    ...cs.map((c) => ({ key: targetKey({ kind: "service_call", id: c.id }), kind: "service_call" as const, label: `Service call ${c.number} · ${c.customer}` })),
  ];
}

/** Labels for targets that may no longer be offered (a closed project still allocated on a voucher being edited). */
export async function targetLabels(db: DB, targets: CostTarget[]): Promise<Map<string, string>> {
  const ids = (k: CostTargetKind) => [...new Set(targets.flatMap((t) => (t.kind !== "overhead" && t.kind === k ? [t.id] : [])))];
  const [p, o, a, s] = [ids("project"), ids("order"), ids("amc"), ids("service_call")];
  const [ps, os, ks, cs] = await Promise.all([
    p.length ? db.select({ id: projects.id, code: projects.code, name: projects.name }).from(projects).where(inArray(projects.id, p)) : [],
    o.length ? db.select({ id: salesOrders.id, number: salesOrders.number, customer: customers.name }).from(salesOrders).innerJoin(customers, eq(customers.id, salesOrders.customerId)).where(inArray(salesOrders.id, o)) : [],
    a.length ? db.select({ id: amcContracts.id, number: amcContracts.number, customer: customers.name }).from(amcContracts).innerJoin(customers, eq(customers.id, amcContracts.customerId)).where(inArray(amcContracts.id, a)) : [],
    s.length ? db.select({ id: serviceCalls.id, number: serviceCalls.number, customer: customers.name }).from(serviceCalls).innerJoin(customers, eq(customers.id, serviceCalls.customerId)).where(inArray(serviceCalls.id, s)) : [],
  ]);
  const out = new Map<string, string>([["overhead", "Office / general overhead"]]);
  for (const r of ps) out.set(targetKey({ kind: "project", id: r.id }), `Project ${r.code} · ${r.name}`);
  for (const r of os) out.set(targetKey({ kind: "order", id: r.id }), `Order ${r.number} · ${r.customer}`);
  for (const r of ks) out.set(targetKey({ kind: "amc", id: r.id }), `AMC ${r.number} · ${r.customer}`);
  for (const r of cs) out.set(targetKey({ kind: "service_call", id: r.id }), `Service call ${r.number} · ${r.customer}`);
  return out;
}

/**
 * The target a record page pre-fills on the expense form. An order inside a project gives the project
 * (the one rule against double counting); `movedFrom` then names the order so the form can say why.
 */
export async function presetTarget(db: DB, t: CostTarget | null): Promise<{ target: CostTarget; movedFrom?: string } | null> {
  if (!t || t.kind !== "order") return t ? { target: t } : null;
  const [o] = await db.select({ projectId: salesOrders.projectId, number: salesOrders.number }).from(salesOrders).where(eq(salesOrders.id, t.id));
  if (!o) return null;
  return o.projectId ? { target: { kind: "project", id: o.projectId }, movedFrom: o.number } : { target: t };
}

export type AllocationInput = { target: CostTarget; amount: number };
export type ResolvedAllocation = AllocationColumns & { amount: number };

/**
 * Checks each row's target exists and can take cost, books an order inside a project to that project,
 * merges rows that end up on the same target and checks the shares add up to the voucher amount.
 * Overhead rows are kept as rows with no target, so a voucher can be part site cost and part office cost.
 */
export async function resolveAllocations(db: DB, total: number, rows: AllocationInput[]): Promise<ResolvedAllocation[]> {
  if (!rows.length) return [];
  if (hasDuplicateTargets(rows.map((r) => targetKey(r.target)))) throw new TargetError("The same cost target is selected twice. Please merge the rows");
  const ids = (k: CostTargetKind) => rows.flatMap((r) => (r.target.kind !== "overhead" && r.target.kind === k ? [r.target.id] : []));
  const [os, ks, cs] = await Promise.all([
    ids("order").length ? db.select({ id: salesOrders.id, number: salesOrders.number, status: salesOrders.status, projectId: salesOrders.projectId }).from(salesOrders).where(inArray(salesOrders.id, ids("order"))) : [],
    ids("amc").length ? db.select({ id: amcContracts.id, number: amcContracts.number, status: amcContracts.status }).from(amcContracts).where(inArray(amcContracts.id, ids("amc"))) : [],
    ids("service_call").length ? db.select({ id: serviceCalls.id }).from(serviceCalls).where(inArray(serviceCalls.id, ids("service_call"))) : [],
  ]);
  const orderOf = new Map(os.map((o) => [o.id, o]));
  for (const id of ids("order")) {
    const o = orderOf.get(id);
    if (!o) throw new TargetError("One of the selected orders no longer exists");
    if (o.status === "cancelled") throw new TargetError(`Order ${o.number} is cancelled, so expenses cannot be booked to it`);
  }
  const amcOf = new Map(ks.map((k) => [k.id, k]));
  for (const id of ids("amc")) {
    const k = amcOf.get(id);
    if (!k) throw new TargetError("One of the selected AMC contracts no longer exists");
    if (k.status === "cancelled") throw new TargetError(`AMC ${k.number} is cancelled, so expenses cannot be booked to it`);
  }
  if (cs.length !== new Set(ids("service_call")).size) throw new TargetError("One of the selected service calls no longer exists");

  // the one rule: an order inside a project is booked to the project
  const moved = rows.map((r) => {
    if (r.target.kind !== "order") return r;
    const o = orderOf.get(r.target.id)!;
    return o.projectId ? { target: { kind: "project" as const, id: o.projectId }, amount: r.amount } : r;
  });
  const merged = new Map<string, AllocationInput>();
  for (const r of moved) {
    const k = targetKey(r.target);
    const cur = merged.get(k);
    merged.set(k, cur ? { target: r.target, amount: cur.amount + r.amount } : { ...r });
  }
  const projectIds = [...merged.values()].flatMap((r) => (r.target.kind === "project" ? [r.target.id] : []));
  if (projectIds.length) {
    const found = await db.select({ id: projects.id, code: projects.code, status: projects.status }).from(projects).where(inArray(projects.id, projectIds));
    if (found.length !== projectIds.length) throw new TargetError("One of the selected projects no longer exists");
    const closed = found.find((p) => p.status === "closed");
    if (closed) throw new TargetError(`Project ${closed.code} is closed, so expenses cannot be booked to it`);
  }
  const out = [...merged.values()].map((r) => ({ ...allocationColumns(r.target), amount: round2(r.amount) }));
  const sum = round2(out.reduce((s, a) => s + a.amount, 0));
  if (Math.abs(sum - round2(total)) > 0.01) {
    throw new TargetError(`The shares add up to ₹${sum.toFixed(2)} but the voucher total is ₹${round2(total).toFixed(2)}`);
  }
  return out;
}

const COLUMN = {
  project: expenseAllocations.projectId,
  order: expenseAllocations.orderId,
  amc: expenseAllocations.amcContractId,
  service_call: expenseAllocations.serviceCallId,
} as const;

/** Approved and pending expense totals per record of one kind (rejected vouchers are left out). */
export async function targetExpenses(db: DB, kind: Exclude<CostTargetKind, "overhead">, ids: number[]): Promise<Map<number, TargetExpense>> {
  const out = new Map<number, TargetExpense>();
  if (!ids.length) return out;
  const col = COLUMN[kind];
  const rows = await db.select({
    id: col,
    approved: sql<number>`coalesce(sum(${expenseAllocations.amount}) filter (where ${expenses.status} = 'approved'),0)`.mapWith(Number),
    pending: sql<number>`coalesce(sum(${expenseAllocations.amount}) filter (where ${expenses.status} = 'pending'),0)`.mapWith(Number),
  })
    .from(expenseAllocations)
    .innerJoin(expenses, eq(expenses.id, expenseAllocations.expenseId))
    .where(inArray(col, ids))
    .groupBy(col);
  for (const r of rows) if (r.id != null) out.set(Number(r.id), { approved: round2(Number(r.approved)), pending: round2(Number(r.pending)) });
  return out;
}

/** Approved and pending expenses booked on the service calls of one AMC contract (rolled up into the contract). */
export async function amcCallExpenses(db: DB, contractId: number): Promise<TargetExpense> {
  const [r] = await db.select({
    approved: sql<number>`coalesce(sum(${expenseAllocations.amount}) filter (where ${expenses.status} = 'approved'),0)`.mapWith(Number),
    pending: sql<number>`coalesce(sum(${expenseAllocations.amount}) filter (where ${expenses.status} = 'pending'),0)`.mapWith(Number),
  })
    .from(expenseAllocations)
    .innerJoin(expenses, eq(expenses.id, expenseAllocations.expenseId))
    .innerJoin(serviceCalls, eq(serviceCalls.id, expenseAllocations.serviceCallId))
    .where(eq(serviceCalls.contractId, contractId));
  return { approved: round2(Number(r?.approved ?? 0)), pending: round2(Number(r?.pending ?? 0)) };
}

export type ExpenseByTargetRow = {
  kind: CostTargetKind;
  targetId: number | null;
  label: string;
  category: string;
  approved: number;
  pending: number;
  vouchers: number;
};

/** Report: voucher amounts by cost target and category between two dates (by voucher date). */
export async function expensesByTarget(
  db: DB,
  opts: { from?: string; to?: string; company?: CompanyKey; kind?: CostTargetKind; category?: string; salesperson?: SpValue | null },
): Promise<ExpenseByTargetRow[]> {
  const conds: SQL[] = [inArray(expenses.status, ["approved", "pending"])];
  // v9: one salesperson: only vouchers charged to their orders, projects and AMC contracts (and those contracts' calls)
  const v = opts.salesperson ?? null;
  const spCond = v != null ? or(
    and(sql`${expenseAllocations.orderId} is not null`, spMatch(orderSp(expenseAllocations.orderId), v)),
    and(sql`${expenseAllocations.projectId} is not null`, spMatch(projectSp(expenseAllocations.projectId), v)),
    and(sql`${expenseAllocations.amcContractId} is not null`, spMatch(sql`(select k.salesperson_id from amc_contracts k where k.id = ${expenseAllocations.amcContractId})`, v)),
    and(sql`${expenseAllocations.serviceCallId} is not null`, spMatch(sql`(select k.salesperson_id from service_calls c join amc_contracts k on k.id = c.contract_id where c.id = ${expenseAllocations.serviceCallId})`, v)),
  ) : undefined;
  if (opts.company) conds.push(eq(expenses.company, opts.company));
  if (opts.from) conds.push(sql`${expenses.date} >= ${opts.from}`);
  if (opts.to) conds.push(sql`${expenses.date} <= ${opts.to}`);
  if (opts.category) conds.push(eq(expenses.category, opts.category));
  // Allocated rows, plus vouchers with no allocation row at all (overhead, as entered before v8).
  const [alloc, bare] = await Promise.all([
    db.select({
      projectId: expenseAllocations.projectId, orderId: expenseAllocations.orderId, amcContractId: expenseAllocations.amcContractId, serviceCallId: expenseAllocations.serviceCallId,
      category: expenses.category,
      approved: sql<number>`coalesce(sum(${expenseAllocations.amount}) filter (where ${expenses.status} = 'approved'),0)`.mapWith(Number),
      pending: sql<number>`coalesce(sum(${expenseAllocations.amount}) filter (where ${expenses.status} = 'pending'),0)`.mapWith(Number),
      vouchers: sql<number>`count(distinct ${expenses.id})`.mapWith(Number),
    })
      .from(expenseAllocations)
      .innerJoin(expenses, eq(expenses.id, expenseAllocations.expenseId))
      .where(and(...conds, spCond))
      .groupBy(expenseAllocations.projectId, expenseAllocations.orderId, expenseAllocations.amcContractId, expenseAllocations.serviceCallId, expenses.category),
    db.select({
      category: expenses.category,
      approved: sql<number>`coalesce(sum(${expenses.amount}) filter (where ${expenses.status} = 'approved'),0)`.mapWith(Number),
      pending: sql<number>`coalesce(sum(${expenses.amount}) filter (where ${expenses.status} = 'pending'),0)`.mapWith(Number),
      vouchers: sql<number>`count(*)`.mapWith(Number),
    })
      .from(expenses)
      .where(and(...conds, sql`not exists (select 1 from expense_allocations ea where ea.expense_id = ${expenses.id})`, v != null ? sql`false` : undefined))
      .groupBy(expenses.category),
  ]);
  const targets = alloc.map((r) => targetOfRow(r));
  const labels = await targetLabels(db, targets);
  const rows: ExpenseByTargetRow[] = alloc.map((r, i) => {
    const t = targets[i];
    return {
      kind: t.kind, targetId: t.kind === "overhead" ? null : t.id, label: labels.get(targetKey(t)) ?? targetKey(t), category: r.category,
      approved: round2(Number(r.approved)), pending: round2(Number(r.pending)), vouchers: Number(r.vouchers),
    };
  });
  for (const b of bare) {
    const same = rows.find((r) => r.kind === "overhead" && r.category === b.category);
    if (same) {
      same.approved = round2(same.approved + Number(b.approved));
      same.pending = round2(same.pending + Number(b.pending));
      same.vouchers += Number(b.vouchers);
    } else {
      rows.push({ kind: "overhead", targetId: null, label: "Office / general overhead", category: b.category, approved: round2(Number(b.approved)), pending: round2(Number(b.pending)), vouchers: Number(b.vouchers) });
    }
  }
  const order: Record<CostTargetKind, number> = { project: 0, order: 1, amc: 2, service_call: 3, overhead: 4 };
  return rows
    .filter((r) => !opts.kind || r.kind === opts.kind)
    .sort((a, b) => order[a.kind] - order[b.kind] || a.label.localeCompare(b.label) || a.category.localeCompare(b.category));
}
