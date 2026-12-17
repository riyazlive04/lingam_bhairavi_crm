"use client";
/** Upload step of the consultant BOQ import (step 1 of 2). After a successful analysis it shows the review screen. */
import { startTransition, useActionState, useRef, useState, type ReactNode } from "react";
import { Camera, FileSpreadsheet, ListChecks, Upload, WandSparkles } from "lucide-react";
import { Button, Field, Input } from "@/components/ui";
import { Callout, FormFooter, FormPage, FormSection, SectionCard } from "@/components/patterns";
import { boqSourceKind, fileSizeProblem, fileTypeProblem } from "@/lib/boq-import";
import { analyseBoq } from "../actions";
import type { AnalyseState, ImportCatalogItem } from "../_lib/types";
import { BoqReview } from "./boq-review";
import { CustomerPicker } from "./pickers";

const INITIAL: AnalyseState = { status: "idle" };

export type BoqImportProps = {
  /** Page subtitle for the upload step. */
  intro: string;
  /** <Flash /> from the server page. */
  notices?: ReactNode;
  customers: { id: number; name: string; city: string | null }[];
  catalog: ImportCatalogItem[];
  showCost: boolean;
  defaultMarkup: number;
  gstPct: number;
  today: string;
  canTemplate: boolean;
  initialCustomerId: number | null;
  /** an admin has saved the document reading key, so scans and photos can be read */
  docReaderReady: boolean;
};

const ACCEPT = ".xlsx,.csv,.pdf,image/*,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv,application/pdf";

export function BoqImport(props: BoqImportProps) {
  const [state, formAction, pending] = useActionState(analyseBoq, INITIAL);
  const [dismissed, setDismissed] = useState<string | null>(null);
  const [customerId, setCustomerId] = useState<number | null>(props.initialCustomerId);
  const [projectName, setProjectName] = useState("");
  const [siteLocation, setSiteLocation] = useState("");
  const [file, setFile] = useState<{ name: string; size: number; kind: "sheet" | "pdf" | "photo" } | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  // the chosen file, from either the file picker or the camera button; sent with the form on submit
  const chosen = useRef<File | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const choose = (f: File | undefined, input: HTMLInputElement) => {
    if (!f) { chosen.current = null; setFile(null); setFileError(null); return; }
    const problem = fileTypeProblem(f.name, f.type) ?? fileSizeProblem(f.name, f.type, f.size);
    setFileError(problem);
    chosen.current = problem ? null : f;
    setFile(problem ? null : { name: f.name || "Photo", size: f.size, kind: boqSourceKind(f.name, f.type) ?? "sheet" });
    if (problem) input.value = "";
    // a photo from the camera button replaces whatever the file picker held
    if (input !== fileInput.current && fileInput.current) fileInput.current.value = "";
  };

  if (state.status === "ok" && state.token !== dismissed) {
    return (
      <BoqReview
        key={state.token}
        data={state.data}
        catalog={props.catalog}
        showCost={props.showCost}
        defaultMarkup={props.defaultMarkup}
        defaultGst={props.gstPct}
        today={props.today}
        canTemplate={props.canTemplate}
        onReset={() => { setDismissed(state.token); setFile(null); }}
      />
    );
  }

  const serverError = state.status === "error" ? state.message : null;
  const error = fileError ?? serverError;
  const ready = customerId != null && file != null && !fileError;

  return (
    <FormPage eyebrow="Step 1 of 2" title="Import consultant BOQ" subtitle={props.intro} back={{ href: "/quotations", label: "Quotations" }} notices={props.notices}>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <form
          className="min-w-0 space-y-4"
          aria-describedby={error ? "boq-upload-error" : undefined}
          onSubmit={(e) => {
            // Submit manually so React does not reset the form (the chosen customer and file stay put on errors).
            e.preventDefault();
            if (!ready || pending) return;
            const fd = new FormData(e.currentTarget);
            if (chosen.current) fd.set("file", chosen.current, chosen.current.name || "photo.jpg");
            startTransition(() => formAction(fd));
          }}
        >
          <FormSection title="Upload the consultant's BOQ" description="Excel (.xlsx) or CSV up to 8 MB, or a PDF or photo of the BOQ up to 20 MB.">
            <Field label="Customer" required className="sm:col-span-2" hint="The quotation is made out to this customer">
              <div data-help="boq-import-customer"><CustomerPicker customers={props.customers} value={customerId} onChange={setCustomerId} /></div>
            </Field>
            <Field label="Project name">
              <Input data-help="boq-import-project" name="projectName" maxLength={200} value={projectName} onChange={(e) => setProjectName(e.target.value)} placeholder="For example: hydrant and sprinkler for new plant" />
            </Field>
            <Field label="Site location">
              <Input name="siteLocation" maxLength={200} value={siteLocation} onChange={(e) => setSiteLocation(e.target.value)} placeholder="For example: SIPCOT Phase II, Hosur" />
            </Field>
            <Field label="BOQ file" required className="sm:col-span-2"
              hint={props.docReaderReady
                ? "Every Excel sheet is read (formulas are not run; we read the values Excel saved). PDFs and photos are read into the same rows for you to check."
                : "Every Excel sheet is read. PDFs exported from Excel or AutoCAD work too. Scans and photos need the document reading key, which an admin adds in Settings, System."}>
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <Input
                  ref={fileInput}
                  data-help="boq-import-file"
                  name="file"
                  type="file"
                  required={!file}
                  accept={ACCEPT}
                  className="min-w-0 flex-1 file:mr-3 file:rounded-md file:border-0 file:bg-muted file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-ink"
                  onChange={(e) => choose(e.target.files?.[0], e.target)}
                />
                <label data-help="boq-import-photo"
                  className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-2 text-sm font-medium text-ink hover:bg-muted focus-within:ring-3 focus-within:ring-brand-500/30">
                  <Camera className="icon-sm" aria-hidden />
                  Take a photo
                  <input type="file" accept="image/*" capture="environment" className="sr-only" onChange={(e) => choose(e.target.files?.[0], e.target)} />
                </label>
              </div>
              {file && file.kind !== "sheet" && (
                <p className="mt-1.5 text-caption text-ink-soft">
                  {file.kind === "photo" ? `Photo chosen: ${file.name}. ` : `PDF chosen: ${file.name}. `}
                  {file.kind === "photo" && !props.docReaderReady
                    ? "Photos can only be read once an admin adds the document reading key in Settings, System."
                    : "Reading can take up to a minute for scans and photos."}
                </p>
              )}
            </Field>
            {error && (
              <div id="boq-upload-error" className="sm:col-span-2">
                <Callout tone="danger" title="We could not read this file">{error}</Callout>
              </div>
            )}
          </FormSection>
          <FormFooter cancelHref="/quotations" note={!ready && !pending ? "Choose a customer and a file to continue." : undefined}>
            <Button type="submit" disabled={!ready || pending} data-help="boq-import-read">
              <FileSpreadsheet className="icon-sm" aria-hidden />
              {pending ? (file && file.kind !== "sheet" ? "Reading the document…" : "Reading the BOQ…") : "Read BOQ and match items"}
            </Button>
          </FormFooter>
        </form>

        <div data-help="boq-import-how"><SectionCard title="How it works" className="h-fit">
          <ol className="space-y-4">
            <Step n={1} icon={Upload} title="Upload the BOQ">
              Use the Excel file exactly as the customer or consultant sent it. Every sheet is read, with its sections and BOQ refs. A PDF or a clear photo of the BOQ works too.
            </Step>
            <Step n={2} icon={WandSparkles} title="Check the matches">
              Each row is matched to an item in your catalogue with the latest purchase price and date. Matched rows are ready, rows marked &ldquo;Check&rdquo; need a quick look, and rows with no match are priced by hand.
            </Step>
            <Step n={3} icon={ListChecks} title="Create the quotation">
              A draft quotation is created with the consultant&apos;s own descriptions. Approval rules then apply as usual before it is sent.
            </Step>
          </ol>
          <p className="mt-5 rounded-lg bg-muted px-3 py-2 text-caption text-ink-soft">
            Rows with zero quantity are left out of the quotation. You can still enter a quantity on the review screen.
          </p>
        </SectionCard></div>
      </div>
    </FormPage>
  );
}

function Step({ n, icon: Icon, title, children }: { n: number; icon: typeof Upload; title: string; children: ReactNode }) {
  return (
    <li className="flex gap-3">
      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-brand-50 text-sm font-semibold text-brand-700 dark:bg-brand-950/60 dark:text-brand-300" aria-hidden>{n}</span>
      <div className="min-w-0">
        <p className="flex items-center gap-1.5 text-sm font-medium text-ink"><Icon className="icon-sm text-ink-faint" aria-hidden />{title}</p>
        <p className="mt-0.5 text-sm text-ink-soft">{children}</p>
      </div>
    </li>
  );
}
