"use server";
import { getActiveCompany } from "@/lib/active-company";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { getDb, type DB } from "@/db";
import { expenseAllocations, expenseFiles, expenses } from "@/db/schema";
import { newExpenseHref, parseTargetKey } from "@/lib/expense-targets";
import { TargetError, resolveAllocations, type AllocationInput } from "@/lib/expense-targets-server";
import { requireWrite } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { EXPENSE_CATEGORIES } from "@/lib/constants";
import { addDays, round2, todayIST } from "@/lib/format";
import { canApproveExpenses } from "@/lib/rbac";
import { nextNumber } from "@/lib/sequence";
import { UserError, errMsg, flashUrl, zDate, zId, zOptId, zOptText } from "../projects/_lib/forms";
import { AttachmentError } from "@/lib/attachments";
import { publicError } from "@/lib/errors";
import { addExpenseFile, deleteExpenseFile } from "./_lib/files";

const CATEGORY_KEYS = Object.keys(EXPENSE_CATEGORIES) as [keyof typeof EXPENSE_CATEGORIES, ...(keyof typeof EXPENSE_CATEGORIES)[]];

const Allocation = z.object({
  target: z.string().transform((k, ctx) => {
    const t = parseTargetKey(k);
    if (!t) { ctx.addIssue({ code: "custom", message: "Pick what each share is for, or Office / general overhead" }); return z.NEVER; }
    return t;
  }),
  amount: z.coerce.number().positive("Each share must be more than 0"),
});

const VoucherInput = z.object({
  id: zOptId,
  date: zDate,
  category: z.enum(CATEGORY_KEYS, { message: "Choose a category" }),
  amount: z.coerce.number().positive("Amount must be more than 0").max(10_000_000),
  paidTo: zOptText(120),
  billRef: zOptText(80),
  description: zOptText(1000),
});

function parseAllocations(raw: FormDataEntryValue | null) {
  let data: unknown = [];
  try {
    data = raw ? JSON.parse(String(raw)) : [];
  } catch {
    throw new UserError("The cost allocation data is invalid");
  }
  return z.array(Allocation).max(20, "Too many rows").parse(data);
}

/** Validate allocations against the voucher total (server-side source of truth, see lib/expense-targets). */
async function checkAllocations(db: DB, total: number, allocs: AllocationInput[]) {
  try {
    return await resolveAllocations(db, total, allocs);
  } catch (e) {
    if (e instanceof TargetError) throw new UserError(e.message);
    throw e;
  }
}

export async function saveExpense(form: FormData) {
  const user = await requireWrite("expenses");
  const db = await getDb();
  const rawId = Number(form.get("voucherId")) || 0;
  let target = "/expenses";
  const preset = parseTargetKey(String(form.get("presetTarget") ?? ""));
  const back = rawId > 0 ? `/expenses/${rawId}` : preset ? newExpenseHref(preset) : "/expenses/new";
  try {
    const d = VoucherInput.parse(Object.fromEntries(form));
    if (d.date > addDays(todayIST(), 1)) throw new UserError("Voucher date cannot be in the future");
    const allocs = await checkAllocations(db, d.amount, parseAllocations(form.get("allocations")));
    const amount = round2(d.amount);

    if (d.id) {
      const [ex] = await db.select().from(expenses).where(eq(expenses.id, d.id)).limit(1);
      if (!ex) throw new UserError("Voucher not found");
      if (ex.status !== "pending") throw new UserError("Only vouchers awaiting approval can be edited");
      if (ex.userId !== user.id && user.role !== "admin") throw new UserError("You can only edit your own vouchers");
      await db.transaction(async (tx) => {
        await tx.update(expenses).set({
          date: d.date, category: d.category, amount, paidTo: d.paidTo ?? null, billRef: d.billRef ?? null, description: d.description ?? null,
        }).where(eq(expenses.id, d.id!));
        await tx.delete(expenseAllocations).where(eq(expenseAllocations.expenseId, d.id!));
        if (allocs.length) await tx.insert(expenseAllocations).values(allocs.map((a) => ({ expenseId: d.id!, ...a })));
      });
      await audit(db, user.id, "update", "expense", d.id, { voucherNo: ex.voucherNo, amount, category: d.category, allocations: allocs });
      target = flashUrl(`/expenses/${d.id}`, "ok", `Voucher ${ex.voucherNo} updated`);
    } else {
      const company = await getActiveCompany(user); // v7: the company this session works in
      const row = await db.transaction(async (tx) => {
        const voucherNo = await nextNumber(tx as unknown as DB, "expense", d.date, company);
        const [e] = await tx.insert(expenses).values({
          company, voucherNo, date: d.date, category: d.category, amount, paidTo: d.paidTo ?? null, billRef: d.billRef ?? null,
          description: d.description ?? null, userId: user.id, status: "pending",
        }).returning({ id: expenses.id, voucherNo: expenses.voucherNo });
        if (allocs.length) await tx.insert(expenseAllocations).values(allocs.map((a) => ({ expenseId: e.id, ...a })));
        return e;
      });
      await audit(db, user.id, "create", "expense", row.id, { voucherNo: row.voucherNo, amount, category: d.category, allocations: allocs });
      // a single voucher opens itself, so the bill photo can be added straight away
      target = form.get("next") === "new"
        ? flashUrl("/expenses/new", "ok", `Voucher ${row.voucherNo} saved and awaiting approval`)
        : flashUrl(`/expenses/${row.id}`, "ok", `Voucher ${row.voucherNo} saved. Add a photo of the bill below.`);
    }
  } catch (e) {
    target = flashUrl(back, "err", errMsg(e));
  }
  revalidateCostPages();
  redirect(target);
}

const ReviewInput = z.object({ decision: z.enum(["approve", "reject"]), ids: z.array(zId).min(1, "Select at least one voucher").max(500) });

/** Approve / reject one or many pending vouchers (admin & accounts). Approvers cannot approve their own vouchers unless admin. */
export async function reviewExpenses(form: FormData) {
  const user = await requireWrite("expenses");
  const db = await getDb();
  const back = String(form.get("back") || "/expenses");
  const safeBack = back.startsWith("/expenses") ? back : "/expenses";
  let target = safeBack;
  try {
    if (!canApproveExpenses(user.role)) throw new UserError("Only Accounts or the Owner can approve expenses");
    const d = ReviewInput.parse({ decision: form.get("decision"), ids: form.getAll("ids") });
    const rows = await db.select({ id: expenses.id, voucherNo: expenses.voucherNo, userId: expenses.userId, status: expenses.status })
      .from(expenses).where(inArray(expenses.id, d.ids));
    const eligible = rows.filter((r) => r.status === "pending" && (user.role === "admin" || r.userId !== user.id));
    const skipped = d.ids.length - eligible.length;
    if (!eligible.length) throw new UserError("No selected voucher can be reviewed (already reviewed, or your own voucher)");
    const status = d.decision === "approve" ? "approved" : "rejected";
    await db.update(expenses).set({ status, approvedBy: user.id })
      .where(and(inArray(expenses.id, eligible.map((r) => r.id)), eq(expenses.status, "pending")));
    for (const r of eligible) await audit(db, user.id, d.decision, "expense", r.id, { voucherNo: r.voucherNo, status });
    const msg = `${eligible.length} voucher${eligible.length === 1 ? "" : "s"} ${status}${skipped ? ` (${skipped} skipped)` : ""}`;
    target = flashUrl(safeBack, "ok", msg);
  } catch (e) {
    target = flashUrl(safeBack, "err", errMsg(e));
  }
  revalidateCostPages();
  redirect(target);
}

/** Delete a pending voucher (owner) or any non-approved voucher (admin). */
export async function deleteExpense(form: FormData) {
  const user = await requireWrite("expenses");
  const db = await getDb();
  let target = "/expenses";
  try {
    const id = zId.parse(form.get("id"));
    const [ex] = await db.select().from(expenses).where(eq(expenses.id, id)).limit(1);
    if (!ex) throw new UserError("Voucher not found");
    const allowed = user.role === "admin" ? ex.status !== "approved" : ex.userId === user.id && ex.status === "pending";
    if (!allowed) throw new UserError("Only your own vouchers awaiting approval can be deleted");
    await db.transaction(async (tx) => {
      await tx.delete(expenseAllocations).where(eq(expenseAllocations.expenseId, id));
      await tx.delete(expenseFiles).where(eq(expenseFiles.expenseId, id));
      await tx.delete(expenses).where(eq(expenses.id, id));
    });
    await audit(db, user.id, "delete", "expense", id, { voucherNo: ex.voucherNo, amount: ex.amount });
    target = flashUrl("/expenses", "ok", `Voucher ${ex.voucherNo} deleted`);
  } catch (e) {
    const id = Number(form.get("id")) || 0;
    target = flashUrl(id > 0 ? `/expenses/${id}` : "/expenses", "err", errMsg(e));
  }
  revalidateCostPages();
  redirect(target);
}

/** Expenses show on projects, orders, AMC contracts, service calls and reports. */
function revalidateCostPages() {
  for (const p of ["/expenses", "/projects", "/orders", "/amc", "/service-calls", "/reports"]) revalidatePath(p, "layout");
}

// ---------------------------------------------------------------- bill photos
/** Called from the browser once per file (photos already resized), so each request stays under Vercel's 4.5 MB cap. */
export async function uploadExpenseFile(form: FormData): Promise<{ error?: string }> {
  try {
    const user = await requireWrite("expenses");
    const id = zId.parse(form.get("id"));
    const file = form.get("file");
    if (!(file instanceof File)) throw new AttachmentError("Choose a file to add.");
    await addExpenseFile(await getDb(), user, id, file.name, new Uint8Array(await file.arrayBuffer()));
    revalidatePath(`/expenses/${id}`);
    return {};
  } catch (e) {
    return { error: publicError(e, "The file could not be saved. Please try again.", [AttachmentError]) };
  }
}

export async function removeExpenseFile(form: FormData) {
  const user = await requireWrite("expenses");
  const id = zId.parse(form.get("id"));
  let target: string;
  try {
    await deleteExpenseFile(await getDb(), user, id, zId.parse(form.get("fileId")));
    target = flashUrl(`/expenses/${id}`, "ok", "Photo removed");
  } catch (e) {
    target = flashUrl(`/expenses/${id}`, "err", publicError(e, "Something went wrong. Please try again.", [AttachmentError]));
  }
  revalidatePath(`/expenses/${id}`);
  redirect(target);
}
