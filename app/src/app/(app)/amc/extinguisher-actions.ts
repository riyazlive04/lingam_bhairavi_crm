"use server";
/**
 * AMC extinguisher register: import the customer's list, add or edit a unit, and record the monthly check of each
 * unit on a visit. The import re-reads the uploaded file on Import, so what is saved is what the preview showed for
 * that file. The customer's sheets are formats only: rows are never flagged or refused. Maintainer: Sirah Digital.
 */
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { amcContracts, amcExtinguisherChecks, amcVisits, extinguisherAssets } from "@/db/schema";
import { requireUser, requireWrite } from "@/lib/auth";
import type { SessionUser } from "@/lib/session";
import { audit } from "@/lib/audit";
import { addMonths, todayIST } from "@/lib/format";
import {
  CHECK_RESULT_KEYS, FE_FIELDS, REGISTER_CHECK_ITEM, assetValuesFor, composeExtType, parseExtinguisherSheets, planExtinguisherImport, registerCheckLine,
  type ColumnChoice, type FeField, type ImportPlan, type PlannedRow,
} from "@/lib/amc-extinguishers";
import { UserError, errMsg, flashUrl, zDate, zId, zOptDate, zOptText } from "../projects/_lib/forms";
import { amcAccess } from "./_lib/access";
import { ExtinguisherFileError, readExtinguisherFile } from "./_lib/extinguisher-file";

const PREVIEW_ROWS = 300;

async function requireRegister(): Promise<SessionUser> {
  const user = await requireUser("amc", "contracts");
  if (!amcAccess(user).register) throw new UserError("Only the owner, sales or the coordinator can change the extinguisher list");
  return user;
}

async function loadContract(contractId: number) {
  const db = await getDb();
  const [c] = await db.select({ id: amcContracts.id, number: amcContracts.number, customerId: amcContracts.customerId, endDate: amcContracts.endDate, status: amcContracts.status })
    .from(amcContracts).where(eq(amcContracts.id, contractId)).limit(1);
  if (!c) throw new UserError("Contract not found");
  return c;
}

// ---------------------------------------------------------------- import
export type ExtImportState =
  | { status: "idle" }
  | { status: "error"; message: string }
  | {
      status: "preview"; token: string; fileName: string; counts: ImportPlan["counts"]; sites: ImportPlan["sites"];
      headers: string[]; columns: Partial<Record<FeField, string>>; rows: PlannedRow[]; more: number; sheetsWithoutHeader: string[];
    }
  | { status: "done"; token: string; fileName: string; created: number; updated: number };

function choiceFrom(form: FormData): ColumnChoice {
  try {
    const raw = JSON.parse(String(form.get("columns") ?? "{}")) as Record<string, unknown>;
    const out: ColumnChoice = {};
    for (const f of FE_FIELDS) if (typeof raw[f] === "string") out[f] = String(raw[f]).slice(0, 200);
    return out;
  } catch {
    return {};
  }
}

async function planFrom(form: FormData) {
  const contractId = Number(form.get("contractId")) || 0;
  const c = await loadContract(contractId);
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) throw new ExtinguisherFileError("Choose the Excel or CSV file to upload.");
  const fileName = file.name.replace(/[\\/]/g, "_").slice(0, 160) || "file";
  const sheets = await readExtinguisherFile(fileName, new Uint8Array(await file.arrayBuffer()));
  const parsed = parseExtinguisherSheets(sheets, choiceFrom(form));
  if (!parsed.rows.length) {
    throw new ExtinguisherFileError(parsed.headers.length
      ? "We found the column headings but no extinguisher rows under them."
      : "We could not find the column headings. The sheet needs a heading row such as FE Cylinder Sl. No, Department Location, FE Type and F/E Capacity. Download the blank template to see the columns.");
  }
  const db = await getDb();
  const saved = await db.select({
    id: extinguisherAssets.id, site: extinguisherAssets.site, serialNo: extinguisherAssets.serialNo, location: extinguisherAssets.location,
    extType: extinguisherAssets.extType, capacity: extinguisherAssets.capacity,
  }).from(extinguisherAssets).where(eq(extinguisherAssets.contractId, c.id));
  return { c, fileName, parsed, plan: planExtinguisherImport(parsed.rows, saved) };
}

const importFailure = (e: unknown): ExtImportState => {
  if (e instanceof ExtinguisherFileError) return { status: "error", message: e.message };
  if (e instanceof Error && /permission|signed in/i.test(e.message)) return { status: "error", message: e.message };
  return { status: "error", message: errMsg(e, "Could not read the file. Please try again.") };
};

export async function previewExtinguisherImport(_prev: ExtImportState, form: FormData): Promise<ExtImportState> {
  try {
    await requireRegister();
    const { fileName, parsed, plan } = await planFrom(form);
    return {
      status: "preview", token: `${Date.now()}`, fileName, counts: plan.counts, sites: plan.sites, headers: parsed.headers, columns: parsed.columns,
      rows: plan.rows.slice(0, PREVIEW_ROWS), more: Math.max(0, plan.rows.length - PREVIEW_ROWS), sheetsWithoutHeader: parsed.sheetsWithoutHeader,
    };
  } catch (e) {
    return importFailure(e);
  }
}

export async function applyExtinguisherImport(_prev: ExtImportState, form: FormData): Promise<ExtImportState> {
  try {
    const user = await requireRegister();
    const { c, fileName, plan } = await planFrom(form);
    const db = await getDb();
    const result = await db.transaction(async (tx) => {
      const [{ top }] = await tx.select({ top: sql<number>`coalesce(max(${extinguisherAssets.sortOrder}),0)`.mapWith(Number) })
        .from(extinguisherAssets).where(eq(extinguisherAssets.contractId, c.id));
      let created = 0, updated = 0, order = top;
      for (const r of plan.rows) {
        const v = assetValuesFor(r, c.endDate);
        if (r.action === "update" && r.id) {
          // only filled cells change a saved unit
          const patch: Partial<typeof extinguisherAssets.$inferInsert> = { site: v.site, status: "active" };
          if (r.cylinderNo) patch.serialNo = v.serialNo;
          if (r.location) patch.location = v.location;
          if (r.feType || r.capacity) { patch.extType = v.extType; patch.capacity = v.capacity; }
          if (r.refillDate) patch.lastRefillDate = v.lastRefillDate;
          if (r.nextRefillDue || r.refillDate) patch.nextDueDate = v.nextDueDate;
          if (r.hptDue) patch.hptDueDate = v.hptDueDate;
          if (r.make) patch.make = v.make;
          if (r.remarks) patch.notes = v.notes;
          await tx.update(extinguisherAssets).set(patch).where(and(eq(extinguisherAssets.id, r.id), eq(extinguisherAssets.contractId, c.id)));
          updated++;
        } else {
          order++;
          await tx.insert(extinguisherAssets).values({
            ...v, customerId: c.customerId, contractId: c.id, qty: 1, refillIntervalMonths: 12, status: "active", sortOrder: order,
          });
          created++;
        }
      }
      return { created, updated };
    });
    await audit(db, user.id, "import", "amc_contract", c.id, { number: c.number, file: fileName, extinguishersAdded: result.created, extinguishersUpdated: result.updated });
    revalidatePath(`/amc/${c.id}`);
    revalidatePath("/refills");
    return { status: "done", token: `${Date.now()}`, fileName, ...result };
  } catch (e) {
    return importFailure(e);
  }
}

// ---------------------------------------------------------------- add or edit one unit
const AssetInput = z.object({
  contractId: zId,
  id: z.preprocess((v) => (v === "" || v == null ? undefined : v), z.coerce.number().int().positive().optional()),
  site: zOptText(120),
  serialNo: zOptText(60),
  location: zOptText(200),
  feType: zOptText(40),
  capacity: zOptText(40),
  make: zOptText(60),
  lastRefillDate: zOptDate,
  nextDueDate: zOptDate,
  hptDueDate: zOptDate,
  notes: zOptText(300),
  status: z.enum(["active", "retired"]).default("active"),
});

export async function saveExtinguisher(form: FormData) {
  const contractId = Number(form.get("contractId")) || 0;
  const id = Number(form.get("id")) || 0;
  const back = id ? `/amc/${contractId}/extinguishers/${id}` : `/amc/${contractId}/extinguishers/new`;
  let target = back;
  try {
    const user = await requireRegister();
    const d = AssetInput.parse(Object.fromEntries(form));
    const c = await loadContract(d.contractId);
    const db = await getDb();
    const values = {
      site: d.site ?? null, serialNo: d.serialNo ?? null, location: d.location ?? null, extType: composeExtType(d.feType, d.capacity),
      capacity: d.capacity ?? null, make: d.make ?? null, lastRefillDate: d.lastRefillDate ?? null, hptDueDate: d.hptDueDate ?? null,
      notes: d.notes ?? null, status: d.status,
      nextDueDate: d.nextDueDate ?? (d.lastRefillDate ? addMonths(d.lastRefillDate, 12) : c.endDate),
    };
    if (d.id) {
      const [ex] = await db.select({ id: extinguisherAssets.id }).from(extinguisherAssets)
        .where(and(eq(extinguisherAssets.id, d.id), eq(extinguisherAssets.contractId, c.id))).limit(1);
      if (!ex) throw new UserError("Extinguisher not found on this contract");
      await db.update(extinguisherAssets).set(values).where(eq(extinguisherAssets.id, d.id));
      await audit(db, user.id, "update", "extinguisher_asset", d.id, { contractId: c.id, ...values });
    } else {
      const [{ top }] = await db.select({ top: sql<number>`coalesce(max(${extinguisherAssets.sortOrder}),0)`.mapWith(Number) })
        .from(extinguisherAssets).where(eq(extinguisherAssets.contractId, c.id));
      const [row] = await db.insert(extinguisherAssets).values({
        ...values, customerId: c.customerId, contractId: c.id, qty: 1, refillIntervalMonths: 12, sortOrder: top + 1,
      }).returning({ id: extinguisherAssets.id });
      await audit(db, user.id, "create", "extinguisher_asset", row.id, { contractId: c.id, ...values });
    }
    revalidatePath("/refills");
    target = flashUrl(`/amc/${c.id}?tab=extinguishers`, "ok", d.id ? "Extinguisher saved" : "Extinguisher added");
  } catch (e) {
    target = flashUrl(back, "err", errMsg(e));
  }
  revalidatePath(`/amc/${contractId}`);
  redirect(target);
}

// ---------------------------------------------------------------- monthly checks on a visit
const CheckInput = z.object({
  assetId: z.number().int().positive(),
  result: z.enum(CHECK_RESULT_KEYS).nullable(),
  remarks: z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? undefined : v), z.string().trim().max(300).optional()),
});

/**
 * Saves the extinguisher checks of a visit. A unit with no result has its check removed. The visit keeps one
 * checklist line with the counts ("Fire extinguishers: Register check"). "Save and finish" also marks the visit done.
 */
export async function saveExtinguisherChecks(form: FormData) {
  const contractId = Number(form.get("contractId")) || 0;
  const visitId = Number(form.get("visitId")) || 0;
  const back = `/amc/${contractId}/visits/${visitId}/extinguishers`;
  let target = back;
  try {
    const user = await requireWrite("amc", "contracts");
    const db = await getDb();
    const [v] = await db.select({ v: amcVisits, contractStatus: amcContracts.status })
      .from(amcVisits).innerJoin(amcContracts, eq(amcContracts.id, amcVisits.contractId))
      .where(and(eq(amcVisits.id, visitId), eq(amcVisits.contractId, contractId))).limit(1);
    if (!v) throw new UserError("Visit not found");
    if (v.contractStatus === "cancelled") throw new UserError("This contract is cancelled");
    if (v.v.status === "cancelled") throw new UserError("This visit was cancelled");
    if (!amcAccess(user).manage && v.v.engineerId != null && v.v.engineerId !== user.id) throw new UserError("This visit is assigned to another engineer");
    const finish = form.get("finish") === "1";
    const doneDate = zDate.parse(String(form.get("doneDate") || todayIST()));
    if (doneDate > todayIST()) throw new UserError("Service date cannot be in the future");
    let raw: unknown = [];
    try { raw = JSON.parse(String(form.get("checks") ?? "[]")); } catch { throw new UserError("Checklist data is invalid"); }
    const checks = z.array(CheckInput).max(5000).parse(raw);
    const assets = await db.select({ id: extinguisherAssets.id, serialNo: extinguisherAssets.serialNo, location: extinguisherAssets.location })
      .from(extinguisherAssets).where(and(eq(extinguisherAssets.contractId, contractId), eq(extinguisherAssets.status, "active")));
    const known = new Set(assets.map((a) => a.id));
    const valid = checks.filter((c) => known.has(c.assetId));
    const now = new Date();
    await db.transaction(async (tx) => {
      const clear = valid.filter((c) => c.result == null).map((c) => c.assetId);
      if (clear.length) await tx.delete(amcExtinguisherChecks).where(and(eq(amcExtinguisherChecks.visitId, visitId), inArray(amcExtinguisherChecks.assetId, clear)));
      const set = valid.filter((c) => c.result != null);
      for (let i = 0; i < set.length; i += 200) {
        await tx.insert(amcExtinguisherChecks)
          .values(set.slice(i, i + 200).map((c) => ({ visitId, assetId: c.assetId, result: c.result!, remarks: c.remarks ?? null, checkedBy: user.id, checkedAt: now })))
          .onConflictDoUpdate({
            target: [amcExtinguisherChecks.visitId, amcExtinguisherChecks.assetId],
            set: { result: sql`excluded.result`, remarks: sql`excluded.remarks`, checkedBy: sql`excluded.checked_by`, checkedAt: sql`excluded.checked_at` },
          });
      }
      const all = await tx.select({ assetId: amcExtinguisherChecks.assetId, result: amcExtinguisherChecks.result, remarks: amcExtinguisherChecks.remarks })
        .from(amcExtinguisherChecks).where(eq(amcExtinguisherChecks.visitId, visitId));
      const line = registerCheckLine(all.filter((c) => known.has(c.assetId)), assets, assets.length);
      const checklist = [...(v.v.checklist ?? []).filter((r) => r.item !== REGISTER_CHECK_ITEM), ...(all.length ? [line] : [])];
      const engineerId = v.v.engineerId ?? (user.role === "engineer" ? user.id : null);
      const patch: Partial<typeof amcVisits.$inferInsert> = { checklist, engineerId };
      if (finish || v.v.status === "done") { patch.status = "done"; patch.doneDate = doneDate; }
      await tx.update(amcVisits).set(patch).where(eq(amcVisits.id, visitId));
    });
    const saved = valid.filter((c) => c.result != null);
    const issues = saved.filter((c) => c.result !== "ok").length;
    await audit(db, user.id, "update", "amc_visit", visitId, { contractId, extinguisherChecks: saved.length, issues, finished: finish });
    target = finish
      ? flashUrl(`/amc/${contractId}/visits/${visitId}`, "ok", `Visit done. ${saved.length} extinguisher${saved.length === 1 ? "" : "s"} checked${issues ? `, ${issues} need${issues === 1 ? "s" : ""} attention` : ""}`)
      : flashUrl(back, "ok", "Checks saved");
  } catch (e) {
    target = flashUrl(back, "err", errMsg(e));
  }
  revalidatePath(`/amc/${contractId}`);
  revalidatePath(`/amc/${contractId}/visits/${visitId}`);
  redirect(target);
}
