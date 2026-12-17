"use client";
/**
 * Import the customer's extinguisher list: upload, check which column is which and what will be added or updated,
 * then import. The same file is sent again for the import. Changing the file or a column hides Import until a new
 * preview. Rows are never flagged: the customer's sheet is taken as it is. Maintainer: Sirah Digital.
 */
import { startTransition, useActionState, useState } from "react";
import { Download, Upload } from "lucide-react";
import { Badge, Button, Field, Input, LinkButton, Select, Table, Td, Th } from "@/components/ui";
import { Callout, FormFooter, FormSection } from "@/components/patterns";
import { FE_COLUMNS, sheetDate, type FeField } from "@/lib/amc-extinguishers";
import { applyExtinguisherImport, previewExtinguisherImport, type ExtImportState } from "../extinguisher-actions";

const INITIAL: ExtImportState = { status: "idle" };

export function ExtinguisherImport({ contractId, savedCount }: { contractId: number; savedCount: number }) {
  const [preview, previewAction, previewing] = useActionState(previewExtinguisherImport, INITIAL);
  const [done, applyAction, applying] = useActionState(applyExtinguisherImport, INITIAL);
  const [stale, setStale] = useState(false);
  const [lastOp, setLastOp] = useState<"preview" | "apply" | null>(null);
  const [columns, setColumns] = useState<Partial<Record<FeField, string>>>({});
  const busy = previewing || applying;
  const state = lastOp === "apply" ? done : preview;
  const canApply = !stale && lastOp === "preview" && preview.status === "preview" && preview.counts.new + preview.counts.update > 0;
  // the picker starts from what the server matched, then keeps the user's changes
  const shown = preview.status === "preview" ? { ...preview.columns, ...columns } : columns;

  return (
    <section className="space-y-4">
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (busy) return;
          const op = ((e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null)?.value === "apply" ? "apply" : "preview";
          const fd = new FormData(e.currentTarget);
          setLastOp(op);
          setStale(false);
          startTransition(() => (op === "apply" ? applyAction(fd) : previewAction(fd)));
        }}
        onChange={(e) => { if ((e.target as unknown as HTMLInputElement).name === "file") { setStale(true); setColumns({}); } }}
      >
        <input type="hidden" name="contractId" value={contractId} />
        <input type="hidden" name="columns" value={JSON.stringify(columns)} />
        <FormSection title="Upload the list" columns={1}
          description={<>Excel or CSV. Your own monthly report sheets work as they are, one sheet per site, or one sheet with a Site column. Saved on this contract now: {savedCount}.</>}
          aside={
            <div className="flex flex-wrap gap-2">
              <LinkButton variant="secondary" size="sm" href={`/amc/${contractId}/extinguishers/template`} data-help="amc-ext-template">
                <Download className="icon-sm" aria-hidden /> Blank template
              </LinkButton>
              {savedCount > 0 && (
                <LinkButton variant="secondary" size="sm" href={`/amc/${contractId}/extinguishers/template?data=1`}>
                  <Download className="icon-sm" aria-hidden /> Saved list to edit
                </LinkButton>
              )}
            </div>
          }>
          <Field label="File" hint="Up to 5 MB. Every visible sheet is read. Nothing changes until you press Import.">
            <Input data-help="amc-ext-file" type="file" name="file" required accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" />
          </Field>
        </FormSection>

        {preview.status === "preview" && !stale && lastOp !== "apply" && preview.headers.length > 0 && (
          <FormSection title="Columns" columns={2} description="We matched the headings in your file. Change one if it picked the wrong column, then press Preview again.">
            {FE_COLUMNS.filter((c) => c.key !== "slNo").map((c) => (
              <Field key={c.key} label={c.label}>
                <Select data-help={c.key === "cylinderNo" ? "amc-ext-columns" : undefined} value={shown[c.key] ?? ""}
                  onChange={(e) => { setColumns((m) => ({ ...m, [c.key]: e.target.value })); setStale(true); }}>
                  <option value="">Not in the file</option>
                  {preview.headers.map((h) => <option key={h} value={h}>{h}</option>)}
                </Select>
              </Field>
            ))}
          </FormSection>
        )}

        <FormFooter sticky={false} note={canApply ? "Units with the same site and cylinder number are updated, the rest are added." : undefined}>
          <Button type="submit" value="preview" variant={canApply ? "secondary" : "primary"} disabled={busy} data-help="amc-ext-preview">
            <Upload className="icon-sm" aria-hidden /> {previewing ? "Reading…" : "Preview"}
          </Button>
          {canApply && preview.status === "preview" && (
            <Button type="submit" value="apply" disabled={busy} data-help="amc-ext-import">
              {applying ? "Importing…" : `Import ${preview.counts.new + preview.counts.update} extinguisher${preview.counts.new + preview.counts.update === 1 ? "" : "s"}`}
            </Button>
          )}
        </FormFooter>
      </form>

      {stale && state.status !== "idle" && <p className="text-sm text-ink-soft">The file or a column changed. Press Preview again.</p>}
      {state.status === "error" && <Callout tone="danger" title={lastOp === "apply" ? "Could not import" : "Could not read the file"}>{state.message}</Callout>}

      {state.status === "done" && (
        <Callout tone="success" title="Import finished" action={<LinkButton size="sm" href={`/amc/${contractId}?tab=extinguishers`}>Open the list</LinkButton>}>
          {state.fileName}: {state.created} added, {state.updated} updated.
        </Callout>
      )}

      {state.status === "preview" && !stale && (
        <div className="space-y-4" key={state.token}>
          <p className="text-sm text-ink-soft">
            {state.fileName}: <strong className="text-ink">{state.counts.new}</strong> to add, <strong className="text-ink">{state.counts.update}</strong> to update.
            {" "}Sites: {state.sites.map((s) => `${s.site} (${s.count})`).join(", ")}.
          </p>
          {state.sheetsWithoutHeader.length > 0 && (
            <p className="text-caption text-ink-soft">Sheets with no column headings were left out: {state.sheetsWithoutHeader.join(", ")}.</p>
          )}
          <Table>
            <thead>
              <tr><Th>Site</Th><Th>Cylinder no.</Th><Th>Location</Th><Th>Type</Th><Th>Capacity</Th><Th>Refilled</Th><Th>Refill due</Th><Th>HP test due</Th><Th>Action</Th></tr>
            </thead>
            <tbody>
              {state.rows.map((r) => (
                <tr key={`${r.sheet}-${r.row}`}>
                  <Td className="whitespace-nowrap">{r.site}</Td>
                  <Td className="whitespace-nowrap">{r.cylinderNo}</Td>
                  <Td>{r.location}</Td>
                  <Td>{r.feType}</Td>
                  <Td className="whitespace-nowrap">{r.capacity}</Td>
                  <Td className="whitespace-nowrap tabular-nums">{sheetDate(r.refillDate)}</Td>
                  <Td className="whitespace-nowrap tabular-nums">{sheetDate(r.nextRefillDue)}</Td>
                  <Td className="whitespace-nowrap tabular-nums">{sheetDate(r.hptDue)}</Td>
                  <Td><Badge tone={r.action === "new" ? "green" : "blue"}>{r.action === "new" ? "Add" : "Update"}</Badge></Td>
                </tr>
              ))}
            </tbody>
          </Table>
          {state.more > 0 && <p className="text-caption text-ink-soft">…and {state.more} more rows (all are imported).</p>}
        </div>
      )}
    </section>
  );
}
