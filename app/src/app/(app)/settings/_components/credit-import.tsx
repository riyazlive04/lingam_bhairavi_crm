"use client";
/**
 * Bulk credit limit update: upload a CSV or Excel file, preview matched and unmatched rows, then apply.
 * Matching and applying happen on the server (admin only). Maintainer: Sirah Digital.
 */
import { startTransition, useActionState } from "react";
import { Upload } from "lucide-react";
import { Badge, Button, Field, Input, Table, Td, Th } from "@/components/ui";
import { Callout, FormFooter, FormSection } from "@/components/patterns";
import { SubmitButton } from "@/components/submit-button";
import { money0 } from "@/lib/format";
import { applyCreditImport, previewCreditImport, type CreditPreviewState } from "../document-actions";

const INITIAL: CreditPreviewState = { status: "idle" };

export function CreditImport() {
  const [state, formAction, pending] = useActionState(previewCreditImport, INITIAL);
  const changed = state.status === "ok" ? state.matched.filter((m) => m.changed) : [];
  const payload = JSON.stringify(changed.map((m) => ({ customerId: m.customerId, creditLimit: m.creditLimit, creditDays: m.creditDays })));

  return (
    <section className="space-y-4" data-help="settings-credit-import">
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (pending) return;
          const fd = new FormData(e.currentTarget);
          startTransition(() => formAction(fd));
        }}
      >
        <FormSection title="Update credit limits in bulk" columns={1}
          description="Upload a CSV or Excel (.xlsx) file with the columns Customer name and Credit limit, and optionally Credit days. Customers are matched by exact name (capital letters and extra spaces ignored).">
          <Field label="File" hint="Up to 2 MB. Nothing is changed until you check the preview and apply it.">
            <Input type="file" name="file" required accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" />
          </Field>
        </FormSection>
        <FormFooter sticky={false}>
          <Button type="submit" disabled={pending}><Upload className="icon-sm" aria-hidden /> {pending ? "Reading…" : "Preview"}</Button>
        </FormFooter>
      </form>

      {state.status === "error" && <Callout tone="danger" title="Could not read the file">{state.message}</Callout>}

      {state.status === "ok" && (
        <div className="space-y-4" key={state.token}>
          <p className="text-sm text-ink-soft">
            {state.fileName}: <strong className="text-ink">{state.matched.length}</strong> matched ({changed.length} to change),{" "}
            <strong className="text-ink">{state.unmatched.length}</strong> not matched.
          </p>
          {state.matched.length > 0 && (
            <Table>
              <thead>
                <tr>
                  <Th>Row</Th><Th>Customer</Th><Th className="text-right">Credit limit now</Th><Th className="text-right">New limit</Th>
                  {state.hasDays && <><Th className="text-right">Credit days now</Th><Th className="text-right">New days</Th></>}
                  <Th>Change</Th>
                </tr>
              </thead>
              <tbody>
                {state.matched.map((m) => (
                  <tr key={m.row}>
                    <Td>{m.row}</Td><Td>{m.name}</Td>
                    <Td className="text-right tabular-nums">{m.before.creditLimit > 0 ? money0(m.before.creditLimit) : "No limit"}</Td>
                    <Td className="text-right tabular-nums">{m.creditLimit > 0 ? money0(m.creditLimit) : "No limit"}</Td>
                    {state.hasDays && <><Td className="text-right tabular-nums">{m.before.paymentTermsDays}</Td><Td className="text-right tabular-nums">{m.creditDays ?? "unchanged"}</Td></>}
                    <Td>{m.changed ? <Badge tone="blue">Update</Badge> : <Badge tone="gray">Same</Badge>}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
          {state.unmatched.length > 0 && (
            <Callout tone="warning" title={`${state.unmatched.length} row${state.unmatched.length === 1 ? "" : "s"} not matched (will be skipped)`}>
              <ul className="list-disc space-y-0.5 pl-5">
                {state.unmatched.slice(0, 200).map((u) => <li key={u.row}>Row {u.row}{u.name ? ` (${u.name})` : ""}: {u.reason}</li>)}
              </ul>
            </Callout>
          )}
          {changed.length > 0 ? (
            <form action={applyCreditImport}>
              <input type="hidden" name="payload" value={payload} />
              <FormFooter sticky={false} note="Each change is recorded in the audit log.">
                <SubmitButton pendingText="Applying…" confirm={`Update the credit limit of ${changed.length} customer${changed.length === 1 ? "" : "s"}?`}>
                  Apply {changed.length} change{changed.length === 1 ? "" : "s"}
                </SubmitButton>
              </FormFooter>
            </form>
          ) : state.matched.length > 0 && <p className="text-sm text-ink-soft">Every matched customer already has these values. Nothing to apply.</p>}
        </div>
      )}
    </section>
  );
}
