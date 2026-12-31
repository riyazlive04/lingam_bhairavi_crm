/**
 * v10 (client meeting 31 Dec 2026) on the order page: 1. the customer's PO copy, 2. Sales checks the PO against the
 * order (the owner approves a PO value that differs), 3. the order acceptance to the customer; after that the order's
 * lines go to What to buy. Maintainer: Sirah Digital.
 */
import Link from "@/components/link";
import { eq } from "drizzle-orm";
import { CheckCircle2, ClipboardCheck, FileCheck2, Printer } from "lucide-react";
import type { DB } from "@/db";
import { customers, salesOrders } from "@/db/schema";
import type { SessionUser } from "@/lib/session";
import { canCreateOrders, canRead, canWrite } from "@/lib/rbac";
import { fmtDate, money, round2 } from "@/lib/format";
import { istDate } from "@/lib/quotations";
import { ACCEPTANCE_VIA, PO_CHECKS, POSTATE_LABEL, acceptanceState, canCheckCustomerPo, isAcceptanceVia, poDiffers, poState } from "@/lib/order-acceptance";
import { salespersonNames } from "@/lib/salesperson-server";
import { Field, Input, Select, Textarea, cx } from "@/components/ui";
import { Callout, SectionCard, StatusPill } from "@/components/patterns";
import { SubmitButton } from "@/components/submit-button";
import { AttachmentList } from "@/components/attachment-list";
import { FileUpload } from "@/components/file-upload";
import { ORDER_FILES_PER_ORDER, canRemoveOrderFiles, listOrderFiles } from "../_lib/files";
import { approvePoDifference, checkCustomerPo, emailOrderAcceptance, markAcceptanceSent, removeOrderFile, uploadOrderFile } from "../po-actions";

type Order = typeof salesOrders.$inferSelect;

function Step({ n, title, done, children }: { n: number; title: string; done: boolean; children: React.ReactNode }) {
  return (
    <li className="relative pl-9">
      <span className={cx("absolute left-0 top-0 grid h-6 w-6 place-items-center rounded-full text-xs font-semibold",
        done ? "bg-success/15 text-success" : "bg-muted text-ink-soft")} aria-hidden>{done ? <CheckCircle2 className="h-4 w-4" /> : n}</span>
      <p className="text-sm font-semibold text-ink">{title}{done && <span className="sr-only"> (done)</span>}</p>
      <div className="mt-2 space-y-3">{children}</div>
    </li>
  );
}

export async function PoAcceptanceCard({ db, o, user }: { db: DB; o: Order; user: SessionUser }) {
  const commercial = canWrite(user, "orders") && canCreateOrders(user.role); // sends the order acceptance
  const checker = canRead(user, "orders") && canCheckCustomerPo(user.role); // uploads the PO copy and checks it
  const isOwner = user.role === "admin";
  const [files, names, [cust]] = await Promise.all([
    listOrderFiles(db, o.id),
    salespersonNames(db, [o.poCheckedBy, o.poApprovedBy, o.acceptanceSentBy]),
    db.select({ email: customers.email }).from(customers).where(eq(customers.id, o.customerId)),
  ]);
  const ps = poState(o);
  const as = acceptanceState(o);
  const sent = as === "sent";
  const total = Number(o.total);
  const diff = o.poValue == null ? 0 : round2(Number(o.poValue) - total);
  const open = o.status === "open" || o.status === "partial";
  const who = (id: number | null) => (id ? names.get(id) ?? "someone" : "someone");
  const when = (d: Date | null) => (d ? fmtDate(istDate(d)) : "");

  return (
    <SectionCard id="po-acceptance" icon={ClipboardCheck} title="Customer PO and order acceptance" dataHelp="order-po-acceptance"
      description={o.acceptanceRequired
        ? "Sales or Accounts check the customer's PO against this order, then Sales sends the order acceptance. The order goes to What to buy once it is sent."
        : "This order was punched before the PO check, so it already counts in What to buy. You can still check the PO and send the order acceptance."}
      actions={<StatusPill status={sent ? "sent" : ps === "checked" ? "approved" : ps === "waiting_owner" ? "pending" : "draft"}
        label={sent ? "Order acceptance sent" : POSTATE_LABEL[ps]} />}>
      <ol className="space-y-6">
        <Step n={1} title="Customer's PO copy" done={files.length > 0}>
          {checker && open && (files.length < ORDER_FILES_PER_ORDER
            ? <FileUpload id={o.id} action={uploadOrderFile} label="Upload the PO copy (PDF or photo)" dataHelp="order-po-file-add" />
            : <p className="text-caption text-ink-soft">This order holds the most files allowed ({ORDER_FILES_PER_ORDER}). Remove one to add another.</p>)}
          <AttachmentList files={files} baseHref={`/orders/${o.id}/files`} ownerId={o.id}
            remove={checker && canRemoveOrderFiles(sent, user.role) ? removeOrderFile : undefined} empty="No PO copy uploaded yet." />
        </Step>

        <Step n={2} title="Check the PO against this order" done={ps === "checked"}>
          {o.poCheckedAt && o.poValue != null && (
            <p className="text-sm text-ink-soft" data-help="order-po-check-result">
              Checked by {who(o.poCheckedBy)} on {when(o.poCheckedAt)}: PO value <b className="text-ink">{money(Number(o.poValue))}</b>, order value <b className="text-ink">{money(total)}</b>
              {poDiffers(Number(o.poValue), total) ? <span className="text-warning">, difference {money(diff)}</span> : ", matching"}.
              {o.poCheckNote && <> Note: {o.poCheckNote}</>}
              {o.poApprovedAt && poDiffers(Number(o.poValue), total) && <> Approved by {who(o.poApprovedBy)} on {when(o.poApprovedAt)}.</>}
            </p>
          )}
          {ps === "waiting_owner" && (
            <Callout tone="warning" title="The PO value differs from the order">
              {isOwner ? "Check the difference and the note, then approve it so Sales can send the order acceptance." : "The owner must approve the difference before the order acceptance can be sent."}
              {isOwner && (
                <form action={approvePoDifference} className="mt-3">
                  <input type="hidden" name="orderId" value={o.id} />
                  <SubmitButton size="sm" variant="success" pendingText="Approving…" data-help="order-po-approve">Approve the difference</SubmitButton>
                </form>
              )}
            </Callout>
          )}
          {checker && open && !sent && (
            <details className="group rounded-lg border border-line p-3" open={ps === "not_checked"}>
              <summary className="cursor-pointer select-none text-sm font-medium text-brand-700 dark:text-brand-300">{ps === "not_checked" ? "Check the PO" : "Check again"}</summary>
              <form action={checkCustomerPo} className="mt-3 grid gap-3 sm:grid-cols-2">
                <input type="hidden" name="orderId" value={o.id} />
                <Field label="PO value before GST" required hint={`Order value before GST: ${money(total)}`}>
                  <Input name="poValue" inputMode="decimal" required placeholder="As on the customer's PO" defaultValue={o.poValue ?? ""} data-help="order-po-value" />
                </Field>
                <fieldset className="sm:row-span-2">
                  <legend className="mb-1 text-caption font-medium text-ink">Checked against the PO</legend>
                  {PO_CHECKS.map((c) => (
                    <label key={c.key} className="flex items-center gap-2 py-0.5 text-sm">
                      <input type="checkbox" name={c.key} required className="h-4 w-4" /> {c.label}
                    </label>
                  ))}
                </fieldset>
                <Field label="Note" hint="Required when the PO value differs: say what differs, for the owner">
                  <Textarea name="note" maxLength={1000} className="min-h-14" defaultValue={o.poCheckNote ?? ""} />
                </Field>
                <div className="sm:col-span-2">
                  <SubmitButton size="sm" pendingText="Saving…" data-help="order-po-check" disabled={files.length === 0}>
                    <FileCheck2 className="icon-sm" aria-hidden /> Mark PO checked
                  </SubmitButton>
                  {files.length === 0 && <p className="mt-1 text-caption text-ink-soft">Upload the PO copy first.</p>}
                </div>
              </form>
            </details>
          )}
        </Step>

        <Step n={3} title="Order acceptance to the customer" done={sent}>
          {sent && (
            <p className="text-sm text-ink-soft">
              Sent by {who(o.acceptanceSentBy)} on {when(o.acceptanceSentAt)}{isAcceptanceVia(o.acceptanceSentVia) ? ` (${ACCEPTANCE_VIA[o.acceptanceSentVia]})` : ""}. The order is in What to buy.
            </p>
          )}
          {as === "blocked" && <p className="text-sm text-ink-soft">Available once the PO is checked{ps === "waiting_owner" ? " and the owner approves the difference" : ""}.</p>}
          {(as === "ready" || as === "sent" || (as === "not_required" && ps === "checked")) && (
            <div className="flex flex-wrap gap-2">
              <Link href={`/orders/${o.id}/acceptance`} target="_blank" className="inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-1.5 text-sm font-medium text-brand-700 hover:bg-muted dark:text-brand-300" data-help="order-acceptance-print">
                <Printer className="icon-sm" aria-hidden /> View / print order acceptance
              </Link>
            </div>
          )}
          {commercial && (as === "ready" || as === "sent" || (as === "not_required" && ps === "checked")) && (
            <div className="grid gap-3 lg:grid-cols-2">
              <form action={emailOrderAcceptance} className="space-y-2 rounded-lg border border-line p-3">
                <input type="hidden" name="orderId" value={o.id} />
                <p className="text-sm font-medium text-ink">{sent ? "Email it again" : "Email to the customer"}</p>
                <Field label="To" required><Input name="to" type="email" required maxLength={200} defaultValue={cust?.email ?? ""} /></Field>
                <Field label="CC"><Input name="cc" type="email" maxLength={200} /></Field>
                <Field label="Message" hint="Optional. Blank: a standard thank-you for the PO"><Textarea name="message" maxLength={2000} className="min-h-14" /></Field>
                <SubmitButton size="sm" pendingText="Sending…" data-help="order-acceptance-email">Email order acceptance</SubmitButton>
              </form>
              {!sent && (
                <form action={markAcceptanceSent} className="space-y-2 rounded-lg border border-line p-3">
                  <input type="hidden" name="orderId" value={o.id} />
                  <p className="text-sm font-medium text-ink">Sent another way</p>
                  <Field label="How it was sent">
                    <Select name="via" defaultValue="whatsapp">
                      <option value="whatsapp">{ACCEPTANCE_VIA.whatsapp}</option>
                      <option value="hand">{ACCEPTANCE_VIA.hand}</option>
                    </Select>
                  </Field>
                  <p className="text-caption text-ink-soft">Print or save the order acceptance as PDF, send it, then mark it here.</p>
                  <SubmitButton size="sm" variant="secondary" pendingText="Saving…" data-help="order-acceptance-mark-sent">Mark as sent</SubmitButton>
                </form>
              )}
            </div>
          )}
        </Step>
      </ol>
    </SectionCard>
  );
}
