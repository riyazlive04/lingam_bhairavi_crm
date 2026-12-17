"use client";
/**
 * Masters import: upload a CSV or Excel sheet, see what will be added, updated or skipped, then import.
 * The same file is sent again for the import, and the server matches it afresh. Changing the file or the mode
 * hides the Import button until a new preview. Maintainer: Sirah Digital.
 */
import { startTransition, useActionState, useState } from "react";
import { Download, Upload } from "lucide-react";
import { Badge, Button, Field, Input, LinkButton, Table, Td, Th } from "@/components/ui";
import { Callout, FormFooter, FormSection } from "@/components/patterns";
import { MASTER_SPECS, type MasterKind } from "@/lib/master-import";
import { applyMasterImport, previewMasterImport, type MasterImportState } from "../import-actions";

const INITIAL: MasterImportState = { status: "idle" };
const ACTION_TONE = { new: "green", update: "blue", same: "gray" } as const;
const ACTION_LABEL = { new: "Add", update: "Update", same: "No change" } as const;

export function MasterImport({ kind, counts }: { kind: MasterKind; counts: string }) {
  const spec = MASTER_SPECS[kind];
  const [preview, previewAction, previewing] = useActionState(previewMasterImport, INITIAL);
  const [done, applyAction, applying] = useActionState(applyMasterImport, INITIAL);
  const [stale, setStale] = useState(false);
  const [lastOp, setLastOp] = useState<"preview" | "apply" | null>(null);
  const busy = previewing || applying;
  const state = lastOp === "apply" ? done : preview;
  const canApply = !stale && lastOp === "preview" && preview.status === "preview" && preview.kind === kind && preview.counts.new + preview.counts.update > 0;

  return (
    <section className="space-y-4" data-help={`import-${kind}`}>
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
        onChange={(e) => { const n = (e.target as unknown as HTMLInputElement).name; if (n === "file" || n === "mode") setStale(true); }}
      >
        <input type="hidden" name="kind" value={kind} />
        <FormSection title={`Import ${spec.title.toLowerCase()}`} columns={1}
          description={<>{spec.matchHint} Blank cells never clear what is saved, and nothing is deleted. Saved now: {counts}.</>}
          aside={
            <div className="flex flex-wrap gap-2">
              <LinkButton variant="secondary" size="sm" href={`/settings/imports/template?kind=${kind}`} data-help="import-template">
                <Download className="icon-sm" aria-hidden /> Blank template
              </LinkButton>
              <LinkButton variant="secondary" size="sm" href={`/settings/imports/template?kind=${kind}&data=1`} data-help="import-export-current">
                <Download className="icon-sm" aria-hidden /> Current {spec.plural} to edit
              </LinkButton>
            </div>
          }>
          <Field label="File" hint="CSV or Excel (.xlsx), up to 5 MB and 5,000 rows. The first sheet is read. Nothing changes until you press Import.">
            <Input type="file" name="file" required accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" />
          </Field>
          <fieldset className="space-y-1.5">
            <legend className="text-sm font-medium">Rows that match a saved {spec.noun}</legend>
            <label className="flex items-center gap-2 text-sm"><input type="radio" name="mode" value="update" defaultChecked /> Update them with the filled cells</label>
            <label className="flex items-center gap-2 text-sm"><input type="radio" name="mode" value="add" /> Leave them as they are (add new {spec.plural} only)</label>
          </fieldset>
        </FormSection>
        <FormFooter sticky={false} note={canApply ? "Each record added or updated is recorded in the audit log." : undefined}>
          <Button type="submit" value="preview" variant={canApply ? "secondary" : "primary"} disabled={busy}>
            <Upload className="icon-sm" aria-hidden /> {previewing ? "Reading…" : "Preview"}
          </Button>
          {canApply && preview.status === "preview" && (
            <Button type="submit" value="apply" disabled={busy}
              onClick={(e) => { if (!confirm(`Import ${preview.counts.new} new and ${preview.counts.update} updated ${spec.plural}?`)) e.preventDefault(); }}>
              {applying ? "Importing…" : `Import ${preview.counts.new + preview.counts.update} ${preview.counts.new + preview.counts.update === 1 ? spec.noun : spec.plural}`}
            </Button>
          )}
        </FormFooter>
      </form>

      {stale && state.status !== "idle" && <p className="text-sm text-ink-soft">The file or the choice changed. Press Preview again.</p>}
      {state.status === "error" && <Callout tone="danger" title={lastOp === "apply" ? "Could not import" : "Could not read the file"}>{state.message}</Callout>}

      {state.status === "done" && (
        <Callout tone="success" title="Import finished">
          {state.fileName}: {state.result.created} added, {state.result.updated} updated, {state.result.unchanged} unchanged, {state.result.skipped} skipped
          {state.result.templatesCreated ? `; ${state.result.templatesCreated} new template${state.result.templatesCreated === 1 ? "" : "s"}` : ""}.
        </Callout>
      )}

      {state.status === "preview" && !stale && (
        <div className="space-y-4" key={state.token}>
          <p className="text-sm text-ink-soft">
            {state.fileName}: <strong className="text-ink">{state.counts.new}</strong> to add, <strong className="text-ink">{state.counts.update}</strong> to update,{" "}
            <strong className="text-ink">{state.counts.same}</strong> already the same, <strong className="text-ink">{state.counts.skipped}</strong> skipped.
            {state.newTemplates.length > 0 && <> New templates: {state.newTemplates.join(", ")}.</>}
          </p>
          {state.rows.length > 0 && (
            <Table>
              <thead><tr><Th>Row</Th><Th>{kind === "boq" ? "Template and line" : spec.noun[0].toUpperCase() + spec.noun.slice(1)}</Th><Th>Action</Th><Th>What changes</Th></tr></thead>
              <tbody>
                {state.rows.map((r) => (
                  <tr key={r.row}>
                    <Td>{r.row}</Td>
                    <Td>{r.label}{r.note && <div className="text-caption text-ink-soft">{r.note}</div>}</Td>
                    <Td><Badge tone={ACTION_TONE[r.action]}>{ACTION_LABEL[r.action]}</Badge></Td>
                    <Td className="text-caption text-ink-soft">{r.action === "update" ? r.changes.map((c) => labelOf(kind, c)).join(", ") : r.action === "new" ? "New" : ""}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
          {state.more > 0 && <p className="text-caption text-ink-soft">…and {state.more} more rows (all are imported).</p>}
          {state.skipped.length > 0 && (
            <Callout tone="warning" title={`${state.counts.skipped} row${state.counts.skipped === 1 ? "" : "s"} skipped`}>
              <ul className="list-disc space-y-0.5 pl-5">
                {state.skipped.map((s) => <li key={s.row}>Row {s.row}{s.label ? ` (${s.label})` : ""}: {s.reason}</li>)}
              </ul>
            </Callout>
          )}
          {!canApply && state.counts.new + state.counts.update === 0 && <p className="text-sm text-ink-soft">Nothing to import: every row is already saved or skipped.</p>}
        </div>
      )}
    </section>
  );
}

function labelOf(kind: MasterKind, key: string) {
  return MASTER_SPECS[kind].cols.find((c) => c.key === key)?.label ?? key;
}
