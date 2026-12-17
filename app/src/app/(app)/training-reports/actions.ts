"use server";
/**
 * v8 Fire Fighting Training Reports: create, edit, delete, and read an attendee list from an Excel or CSV file.
 * Area "training" of the AMC and service module (lib/rbac). Every change is audited. Maintainer: Sirah Digital.
 */
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, type DB } from "@/db";
import { customers, salesOrders, trainingAttendees, trainingReports } from "@/db/schema";
import { requireWrite } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { diffFields } from "@/lib/audit-diff";
import { getActiveCompany } from "@/lib/active-company";
import { inheritCompany } from "@/lib/companies";
import { nextNumber } from "@/lib/sequence";
import { cleanAttendees, parseAttendeeGrid, parseTrainingSections, trainingSectionsFromForm, TRAINING_MAX_ATTENDEES, type TrainingAttendee } from "@/lib/training-report";
import { UserError, errMsg, flashUrl } from "../projects/_lib/forms";
import { CreditFileError, readSheetFile } from "../settings/_lib/credit-file";
import type { Tx } from "@/lib/orders";

const LIST = "/training-reports";
const ATTENDEE_FILE_MAX_BYTES = 2 * 1024 * 1024;
const optText = (max: number) => z.preprocess((v) => (typeof v === "string" && v.trim() ? v.trim() : undefined), z.string().max(max).optional());
const optId = z.preprocess((v) => (v === "" || v == null ? undefined : v), z.coerce.number().int().positive().optional());

const Header = z.object({
  customerId: z.preprocess((v) => (v === "" || v == null ? undefined : v), z.coerce.number({ message: "Pick the customer" }).int().positive("Pick the customer")),
  orderId: optId,
  customerPo: optText(120),
  reportDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Enter the training date"),
  trainerName: optText(160),
  clientRepresentative: optText(160),
});

function readForm(form: FormData) {
  const h = Header.parse(Object.fromEntries(form));
  let raw: unknown;
  try { raw = JSON.parse(String(form.get("attendees") ?? "[]")); } catch { throw new UserError("The attendee list could not be read. Please try again."); }
  if (!Array.isArray(raw)) throw new UserError("The attendee list could not be read. Please try again.");
  if (raw.length > TRAINING_MAX_ATTENDEES) throw new UserError(`At most ${TRAINING_MAX_ATTENDEES} attendees on one report`);
  const attendees = cleanAttendees(raw as Partial<Record<keyof TrainingAttendee, unknown>>[]);
  return { h, attendees, sections: trainingSectionsFromForm(form) };
}

/** The order must belong to the customer; its company decides the report's company. */
async function checkOrder(db: DB | Tx, customerId: number, orderId?: number) {
  const [c] = await db.select({ id: customers.id }).from(customers).where(eq(customers.id, customerId));
  if (!c) throw new UserError("Customer not found");
  if (!orderId) return null;
  const [o] = await db.select({ customerId: salesOrders.customerId, company: salesOrders.company, number: salesOrders.number }).from(salesOrders).where(eq(salesOrders.id, orderId));
  if (!o) throw new UserError("Order not found");
  if (o.customerId !== customerId) throw new UserError(`Order ${o.number} belongs to a different customer`);
  return o;
}

async function saveAttendees(tx: Tx, reportId: number, rows: TrainingAttendee[]) {
  await tx.delete(trainingAttendees).where(eq(trainingAttendees.reportId, reportId));
  for (let i = 0; i < rows.length; i += 200) {
    const chunk = rows.slice(i, i + 200);
    await tx.insert(trainingAttendees).values(chunk.map((a, j) => ({
      reportId, sortOrder: i + j + 1, empNo: a.empNo || null, name: a.name, department: a.department || null, plant: a.plant || null, phone: a.phone || null,
    })));
  }
}

export async function createTrainingReport(form: FormData) {
  const user = await requireWrite("amc", "training");
  const db = await getDb();
  let target: string;
  try {
    const { h, attendees, sections } = readForm(form);
    const active = await getActiveCompany(user);
    const res = await db.transaction(async (tx) => {
      const order = await checkOrder(tx, h.customerId, h.orderId);
      const company = inheritCompany(order, active);
      const number = await nextNumber(tx as unknown as DB, "training_report", h.reportDate, company);
      const [r] = await tx.insert(trainingReports).values({
        company, number, customerId: h.customerId, orderId: h.orderId ?? null, customerPo: h.customerPo ?? null, reportDate: h.reportDate,
        trainerName: h.trainerName ?? null, clientRepresentative: h.clientRepresentative ?? null, sections, createdBy: user.id,
      }).returning({ id: trainingReports.id });
      await saveAttendees(tx, r.id, attendees);
      return { id: r.id, number };
    });
    await audit(db, user.id, "create", "training_report", res.id, { number: res.number, customerId: h.customerId, orderId: h.orderId, attendees: attendees.length });
    revalidatePath(LIST);
    if (h.orderId) revalidatePath(`/orders/${h.orderId}`);
    target = flashUrl(`${LIST}/${res.id}`, "ok", `Training report ${res.number} saved`);
  } catch (e) {
    const keep = new URLSearchParams();
    for (const k of ["customerId", "orderId"]) { const v = form.get(k); if (v) keep.set(k, String(v)); }
    target = flashUrl(`${LIST}/new${keep.toString() ? `?${keep.toString()}` : ""}`, "err", errMsg(e));
  }
  redirect(target);
}

export async function updateTrainingReport(form: FormData) {
  const user = await requireWrite("amc", "training");
  const id = Number(form.get("id"));
  const db = await getDb();
  let target: string;
  try {
    if (!Number.isInteger(id) || id <= 0) throw new UserError("Training report not found");
    const { h, attendees, sections } = readForm(form);
    const res = await db.transaction(async (tx) => {
      const [before] = await tx.select().from(trainingReports).where(eq(trainingReports.id, id)).for("update");
      if (!before) throw new UserError("Training report not found");
      await checkOrder(tx, h.customerId, h.orderId);
      const after = {
        customerId: h.customerId, orderId: h.orderId ?? null, customerPo: h.customerPo ?? null, reportDate: h.reportDate,
        trainerName: h.trainerName ?? null, clientRepresentative: h.clientRepresentative ?? null, sections,
      };
      const oldCount = (await tx.select({ id: trainingAttendees.id }).from(trainingAttendees).where(eq(trainingAttendees.reportId, id))).length;
      await tx.update(trainingReports).set({ ...after, updatedAt: new Date() }).where(eq(trainingReports.id, id));
      await saveAttendees(tx, id, attendees);
      const changes = diffFields({ ...before, sections: parseTrainingSections(before.sections), attendees: oldCount }, { ...after, attendees: attendees.length },
        ["customerId", "orderId", "customerPo", "reportDate", "trainerName", "clientRepresentative", "sections", "attendees"]);
      return { number: before.number, changes, orderIds: [before.orderId, after.orderId] };
    });
    await audit(db, user.id, "update", "training_report", id, { number: res.number }, res.changes);
    revalidatePath(LIST, "layout");
    for (const o of res.orderIds) if (o) revalidatePath(`/orders/${o}`);
    target = flashUrl(`${LIST}/${id}`, "ok", "Training report saved");
  } catch (e) {
    target = flashUrl(id > 0 ? `${LIST}/${id}/edit` : LIST, "err", errMsg(e));
  }
  redirect(target);
}

export async function deleteTrainingReport(form: FormData) {
  const user = await requireWrite("amc", "training");
  const id = Number(form.get("id"));
  const db = await getDb();
  let target: string;
  try {
    const [r] = await db.select().from(trainingReports).where(eq(trainingReports.id, id));
    if (!r) throw new UserError("Training report not found");
    await db.transaction(async (tx) => {
      await tx.delete(trainingAttendees).where(eq(trainingAttendees.reportId, id));
      await tx.delete(trainingReports).where(eq(trainingReports.id, id));
    });
    await audit(db, user.id, "delete", "training_report", id, { number: r.number, customerId: r.customerId, reportDate: r.reportDate });
    revalidatePath(LIST);
    target = flashUrl(LIST, "ok", `Training report ${r.number} deleted`);
  } catch (e) {
    target = flashUrl(id > 0 ? `${LIST}/${id}` : LIST, "err", errMsg(e));
  }
  redirect(target);
}

export type AttendeeFileResult = { ok: true; rows: TrainingAttendee[]; fileName: string } | { ok: false; message: string };

/** Reads an attendee list (.xlsx or .csv with Emp No, Name, Department, Plant, Phone) for the form; nothing is saved here. */
export async function readAttendeeFile(form: FormData): Promise<AttendeeFileResult> {
  try {
    await requireWrite("amc", "training");
    const file = form.get("file");
    if (!(file instanceof File) || file.size === 0) return { ok: false, message: "Choose the Excel or CSV file with the attendee list." };
    const fileName = file.name.replace(/[\\/]/g, "_").slice(0, 160) || "file";
    const grid = await readSheetFile(fileName, new Uint8Array(await file.arrayBuffer()), ATTENDEE_FILE_MAX_BYTES);
    const parsed = parseAttendeeGrid(grid);
    if ("error" in parsed) return { ok: false, message: parsed.error };
    return { ok: true, rows: parsed.rows, fileName };
  } catch (e) {
    if (e instanceof CreditFileError) return { ok: false, message: e.message };
    return { ok: false, message: errMsg(e, "Could not read the file. Please try again.") };
  }
}
