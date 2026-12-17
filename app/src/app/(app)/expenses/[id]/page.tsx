import { parseCompany } from "@/lib/companies";
import Link from "@/components/link";
import { notFound, redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { Camera, Check, FolderKanban, Pencil, Trash2, X } from "lucide-react";
import { getDb } from "@/db";
import { expenseAllocations, expenses, users } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { canApproveExpenses, canOpen } from "@/lib/rbac";
import { EXPENSE_CATEGORIES } from "@/lib/constants";
import { addDays, fmtDate, fmtDateTime, money, todayIST } from "@/lib/format";
import { Flash, LinkButton } from "@/components/ui";
import { ConfirmButton, DetailPage, KeyValueGrid, MetaChip, ResponsiveTable, SectionCard, StatusPill, type Column } from "@/components/patterns";
import { SubmitButton } from "@/components/submit-button";
import { VoucherForm } from "../_components/voucher-form";
import { deleteExpense, removeExpenseFile, reviewExpenses, saveExpense, uploadExpenseFile } from "../actions";
import { EXPENSE_FILES_PER_VOUCHER, listExpenseFiles } from "../_lib/files";
import { FileUpload } from "@/components/file-upload";
import { AttachmentList } from "@/components/attachment-list";
import { categoryLabel } from "../_lib/data";
import { COST_TARGET_LABEL, targetHref, targetKey, targetOfRow } from "@/lib/expense-targets";
import { bookableTargets, targetLabels } from "@/lib/expense-targets-server";

export default async function ExpenseDetailPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; err?: string }> }) {
  const user = await requireUser("expenses");
  const { id } = await params;
  const sp = await searchParams;
  const eid = Number(id);
  if (!Number.isInteger(eid) || eid <= 0) notFound();
  const db = await getDb();
  const approverUser = alias(users, "approver");
  const [row] = await db
    .select({ e: expenses, userName: users.name, approverName: approverUser.name })
    .from(expenses)
    .leftJoin(users, eq(users.id, expenses.userId))
    .leftJoin(approverUser, eq(approverUser.id, expenses.approvedBy))
    .where(eq(expenses.id, eid))
    .limit(1);
  if (!row) notFound();
  const e = row.e;
  const approver = canApproveExpenses(user.role);
  const own = e.userId === user.id;
  if (!approver && !own) redirect("/forbidden");

  const [allocRows, files] = await Promise.all([
    db.select().from(expenseAllocations).where(eq(expenseAllocations.expenseId, e.id)).orderBy(expenseAllocations.id),
    listExpenseFiles(db, e.id),
  ]);
  const labels = await targetLabels(db, allocRows.map((a) => targetOfRow(a)));
  const allocs = allocRows.map((a) => {
    const target = targetOfRow(a);
    const key = targetKey(target);
    return { id: a.id, amount: Number(a.amount), target, key, label: labels.get(key) ?? COST_TARGET_LABEL[target.kind] };
  });
  // a voucher with only overhead rows reads the same as one with no rows
  const onlyOverhead = allocs.every((a) => a.target.kind === "overhead");

  const canEdit = e.status === "pending" && (own || user.role === "admin");
  const canReview = approver && e.status === "pending" && (user.role === "admin" || !own);
  const canDelete = user.role === "admin" ? e.status !== "approved" : own && e.status === "pending";
  const targetList = canEdit ? (await bookableTargets(db, parseCompany(e.company))).map((t) => ({ key: t.key, label: t.label })) : [];
  // keep currently-allocated targets selectable even if they were closed since
  for (const a of allocs) if (canEdit && a.key !== "overhead" && !targetList.some((t) => t.key === a.key)) targetList.push({ key: a.key, label: a.label });

  type Alloc = (typeof allocs)[number];
  const allocCols: Column<Alloc>[] = [
    {
      key: "target", header: "Charged to", card: "title",
      cell: (a) => {
        const href = targetHref(a.target);
        return (
          <>
            {href && canOpen(user, href)
              ? <Link href={href} className="rt-stretch font-medium text-brand-700 hover:underline dark:text-brand-300">{a.label}</Link>
              : <span className="font-medium">{a.label}</span>}
            <div className="text-caption font-normal text-ink-soft">{COST_TARGET_LABEL[a.target.kind]}</div>
          </>
        );
      },
    },
    { key: "amount", header: "Amount", align: "right", card: "amount", nowrap: true, cell: (a) => money(a.amount) },
  ];

  const reviewForm = (decision: "approve" | "reject") => (
    <form action={reviewExpenses}>
      <input type="hidden" name="ids" value={e.id} />
      <input type="hidden" name="back" value={`/expenses/${e.id}`} />
      {decision === "approve" ? (
        <SubmitButton data-help="expense-approve" name="decision" value="approve" variant="success" pendingText="Approving…"><Check className="icon-sm" aria-hidden /> Approve voucher</SubmitButton>
      ) : (
        <ConfirmButton data-help="expense-reject" name="decision" value="reject" variant="secondary" className="text-danger" confirmVariant="danger" stacked pendingText="Rejecting…"
          confirm="Reject this voucher? It will not be added to any cost." confirmLabel="Yes, reject voucher">
          <X className="icon-sm" aria-hidden /> Reject voucher
        </ConfirmButton>
      )}
    </form>
  );

  return (
    <DetailPage
      back={{ href: "/expenses", label: "Expenses" }}
      eyebrow="Expense voucher"
      title={e.voucherNo}
      status={<StatusPill status={e.status} />}
      meta={
        <>
          <MetaChip label="Amount">{money(e.amount)}</MetaChip>
          <MetaChip label="Category">{categoryLabel(e.category)}</MetaChip>
          <MetaChip label="Date">{fmtDate(e.date)}</MetaChip>
          <MetaChip label="By">{row.userName ?? "-"}</MetaChip>
        </>
      }
      primaryAction={canReview ? reviewForm("approve") : canEdit ? <LinkButton href="#edit-voucher" data-help="expense-edit"><Pencil className="icon-sm" aria-hidden /> Edit voucher</LinkButton> : undefined}
      secondaryActions={canReview ? reviewForm("reject") : undefined}
      moreActions={canDelete ? (
        <form action={deleteExpense}>
          <input type="hidden" name="id" value={e.id} />
          <ConfirmButton data-help="expense-delete" variant="ghost" className="text-danger" confirmVariant="danger" stacked pendingText="Deleting…"
            confirm={`Delete voucher ${e.voucherNo}? This cannot be undone.`} confirmLabel="Yes, delete voucher">
            <Trash2 className="icon-sm" aria-hidden /> Delete voucher
          </ConfirmButton>
        </form>
      ) : undefined}
      notices={<Flash ok={sp.ok} err={sp.err} />}
    >
      <div data-help="expense-details"><SectionCard title="Details">
        <KeyValueGrid items={[
          { label: "Date", value: fmtDate(e.date) },
          { label: "Amount", value: money(e.amount) },
          { label: "Category", value: categoryLabel(e.category) },
          { label: "Paid to", value: e.paidTo },
          { label: "Bill or receipt no.", value: e.billRef },
          { label: "Entered by", value: `${row.userName ?? "-"} · ${fmtDateTime(e.createdAt)}` },
          { label: "Reviewed by", value: e.status === "pending" ? <StatusPill status="pending" label="Awaiting approval" /> : row.approverName },
          { label: "Description", value: e.description, wide: true },
        ]} />
      </SectionCard></div>

      <div data-help="expense-charged-to"><SectionCard title="Charged to" icon={FolderKanban} count={allocs.length} flush={!onlyOverhead}
        description={e.status === "pending" ? "Counted in the cost once the voucher is approved." : e.status === "rejected" ? "Rejected, so it is not counted in any cost." : undefined}
        empty={onlyOverhead && "Office / general overhead. This voucher is not charged to a project, order, AMC contract or service call."}>
        <ResponsiveTable flush rows={allocs} columns={allocCols} rowKey={(a) => a.id} caption="Cost allocations" />
      </SectionCard></div>

      <SectionCard id="bill-photos" title="Bill photos" icon={Camera} count={files.length} dataHelp="expense-photos"
        description="A photo of the bill or receipt, for accounts to check. PDF, JPEG, PNG or WebP, up to 4 MB each.">
        {canEdit && (files.length < EXPENSE_FILES_PER_VOUCHER
          ? <div className="mb-4"><FileUpload id={e.id} action={uploadExpenseFile} label="Add a photo of the bill" dataHelp="expense-photo-add" /></div>
          : <p className="mb-4 text-caption text-ink-soft">This voucher holds the most files allowed ({EXPENSE_FILES_PER_VOUCHER}). Remove one to add another.</p>)}
        <AttachmentList files={files} baseHref={`/expenses/${e.id}/files`} ownerId={e.id} remove={canEdit ? removeExpenseFile : undefined}
          empty={canEdit ? "No photo yet. Take a photo of the bill with your phone." : "No bill photo was added."} />
      </SectionCard>

      {canEdit && (
        <section id="edit-voucher" className="scroll-mt-36 space-y-4">
          <h2 className="text-subheading text-ink">Edit voucher</h2>
          <VoucherForm
            action={saveExpense}
            targets={targetList}
            categories={EXPENSE_CATEGORIES}
            maxDate={addDays(todayIST(), 1)}
            stickyFooter={false}
            initial={{
              id: e.id, date: e.date, category: e.category, amount: String(e.amount), paidTo: e.paidTo ?? "", billRef: e.billRef ?? "",
              description: e.description ?? "", allocations: allocs.map((a) => ({ target: a.key, amount: a.amount })),
            }}
          />
        </section>
      )}
    </DetailPage>
  );
}
