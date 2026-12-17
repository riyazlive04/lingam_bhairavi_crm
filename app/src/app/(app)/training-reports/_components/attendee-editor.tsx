"use client";
import { useRef, useState, useTransition } from "react";
import { FileUp, Plus, Trash2 } from "lucide-react";
import { Button, cx } from "@/components/ui";
import { LineItemsTable, li } from "@/components/patterns";
import type { TrainingAttendee } from "@/lib/training-report";
import type { AttendeeFileResult } from "../actions";

const blank = (): TrainingAttendee => ({ empNo: "", name: "", department: "", plant: "", phone: "" });
const COLS: [keyof TrainingAttendee, string, string][] = [
  ["empNo", "Emp No", "w-28"], ["name", "Name", ""], ["department", "Department", "w-40"], ["plant", "Plant", "w-32"], ["phone", "Phone / ID", "w-36"],
];

/**
 * Attendee list: add rows one by one, or import an Excel or CSV sheet (Emp No, Name, Department, Plant, Phone).
 * Posts the rows as JSON in the hidden input "attendees"; rows without a name are left out when saving.
 */
export function AttendeeEditor({ initial, readFile }: { initial: TrainingAttendee[]; readFile: (fd: FormData) => Promise<AttendeeFileResult> }) {
  const [rows, setRows] = useState<TrainingAttendee[]>(initial.length ? initial : [blank()]);
  const [msg, setMsg] = useState<{ tone: "ok" | "err"; text: string } | null>(null);
  const [replace, setReplace] = useState(false);
  const [pending, start] = useTransition();
  const fileRef = useRef<HTMLInputElement>(null);
  const set = (i: number, k: keyof TrainingAttendee, v: string) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  const named = rows.filter((r) => r.name.trim());

  const importFile = () => {
    const f = fileRef.current?.files?.[0];
    if (!f) { setMsg({ tone: "err", text: "Choose the Excel or CSV file first." }); return; }
    const fd = new FormData();
    fd.set("file", f);
    start(async () => {
      const res = await readFile(fd);
      if (!res.ok) { setMsg({ tone: "err", text: res.message }); return; }
      setRows((rs) => [...(replace ? [] : rs.filter((r) => r.name.trim() || r.empNo.trim())), ...res.rows]);
      setMsg({ tone: "ok", text: `${res.rows.length} attendee${res.rows.length === 1 ? "" : "s"} added from ${res.fileName}. Check them, then save.` });
      if (fileRef.current) fileRef.current.value = "";
    });
  };

  return (
    <div className="space-y-3">
      <input type="hidden" name="attendees" value={JSON.stringify(named)} />
      <div className="rounded-xl border border-line p-3" data-help="tr-import">
        <p className="text-sm font-semibold text-ink">Import from Excel or CSV</p>
        <p className="text-caption text-ink-soft">First row with the column names: Emp No, Name, Department, Plant, Phone. Only Name is needed.</p>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <input ref={fileRef} type="file" accept=".xlsx,.csv" aria-label="Attendee list file" className="max-w-full text-sm text-ink file:mr-3 file:rounded-lg file:border file:border-line file:bg-muted file:px-3 file:py-1.5 file:text-sm file:text-ink" />
          <label className="flex items-center gap-2 text-sm text-ink">
            <input type="checkbox" checked={replace} onChange={(e) => setReplace(e.target.checked)} className="icon-sm accent-brand-600" /> Replace the list
          </label>
          <Button type="button" variant="secondary" onClick={importFile} disabled={pending}>
            <FileUp className="icon-sm" aria-hidden /> {pending ? "Reading…" : "Import attendees"}
          </Button>
        </div>
        {msg && <p role={msg.tone === "err" ? "alert" : "status"} className={cx("mt-2 text-sm", msg.tone === "err" ? "text-danger" : "text-success")}>{msg.text}</p>}
      </div>

      <div data-help="tr-attendees"><LineItemsTable minWidth={760} caption="Attendees">
        <thead>
          <tr>
            <th className="w-12">S. no</th>
            {COLS.map(([k, h, w]) => <th key={k} className={w}>{h}</th>)}
            <th className="w-12"><span className="sr-only">Remove</span></th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              <td className="pt-2.5 text-ink-soft">{i + 1}</td>
              {COLS.map(([k, h]) => (
                <td key={k}>
                  <input className={li.input} value={r[k]} maxLength={k === "empNo" ? 40 : k === "phone" ? 60 : k === "name" ? 160 : 120}
                    aria-label={`${h}, row ${i + 1}`} onChange={(e) => set(i, k, e.target.value)} />
                </td>
              ))}
              <td>
                <Button type="button" variant="ghost" size="sm" onClick={() => setRows((rs) => rs.filter((_, j) => j !== i))} aria-label={`Remove row ${i + 1}`}>
                  <Trash2 className="icon-sm" aria-hidden />
                </Button>
              </td>
            </tr>
          ))}
          {rows.length === 0 && <tr><td colSpan={7} className="py-6 text-center text-ink-soft">No attendees yet. Add a row or import a file.</td></tr>}
        </tbody>
      </LineItemsTable></div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button type="button" variant="secondary" onClick={() => setRows((rs) => [...rs, blank()])} data-help="tr-add-attendee">
          <Plus className="icon-sm" aria-hidden /> Add attendee
        </Button>
        <p className="text-caption text-ink-soft" aria-live="polite">{named.length} attendee{named.length === 1 ? "" : "s"} with a name</p>
      </div>
    </div>
  );
}
