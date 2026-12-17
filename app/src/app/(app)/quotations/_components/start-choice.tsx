"use client";
/**
 * Step 1 of a new quotation: one starting point only. "Blank" brings in no lines at all; "Sample BOQ template" and
 * "Master BOQ categories" each bring in their own lines. The server (startQuotation) applies the same rule.
 */
import { useState } from "react";
import { Field, Select } from "@/components/ui";

type Opt = { id: number; name: string };
export type StartMode = "blank" | "template" | "categories";

export function StartChoice({ masterCats, groups, initialMode, templateId, catIds }: {
  masterCats: Opt[];
  groups: { label: string; templates: Opt[] }[];
  initialMode: StartMode;
  templateId: number | null;
  catIds: number[];
}) {
  const [mode, setMode] = useState<StartMode>(initialMode);
  const choices: { key: StartMode; title: string; hint: string }[] = [
    { key: "blank", title: "Blank quotation", hint: "No lines. Add items yourself in the next step." },
    { key: "template", title: "Sample BOQ template", hint: "Starts with the lines of one saved template." },
    ...(masterCats.length ? [{ key: "categories" as const, title: "Master BOQ categories", hint: "Every line of the categories you tick (no site survey needed)." }] : []),
  ];
  return (
    <div className="space-y-3 sm:col-span-2">
      <fieldset data-help="quote-start-choice">
        <legend className="mb-1.5 text-sm font-medium">Start with</legend>
        <div className="grid gap-2 sm:grid-cols-3">
          {choices.map((c) => (
            <label key={c.key} className={`flex cursor-pointer gap-2 rounded-lg border p-3 text-sm ${mode === c.key ? "border-brand-500 bg-brand-50 dark:bg-brand-950/30" : "border-line"}`}>
              <input type="radio" name="startMode" value={c.key} checked={mode === c.key} onChange={() => setMode(c.key)} className="mt-0.5 h-4 w-4 accent-brand-600" />
              <span><span className="font-medium">{c.title}</span><span className="block text-caption text-ink-soft">{c.hint}</span></span>
            </label>
          ))}
        </div>
      </fieldset>

      {mode === "template" && (
        <Field label="Sample BOQ template" required>
          <Select name="templateId" defaultValue={templateId ?? ""} required data-help="quote-template-select">
            <option value="">Choose a template</option>
            {groups.map((g) => (
              <optgroup key={g.label} label={g.label}>
                {g.templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </optgroup>
            ))}
          </Select>
        </Field>
      )}

      {mode === "categories" && (
        <fieldset className="rounded-lg border border-line p-3" data-help="quote-master-categories">
          <legend className="px-1 text-sm font-medium">Master BOQ categories</legend>
          <p className="mb-2 text-caption text-ink-soft">Tick the categories this client needs. Every line of each one appears in the next step; enter quantities and prices there.</p>
          <div className="grid gap-x-4 gap-y-1.5 sm:grid-cols-2 lg:grid-cols-3">
            {masterCats.map((t) => (
              <label key={t.id} className="flex items-center gap-2 text-sm">
                <input type="checkbox" name="cat" value={t.id} defaultChecked={catIds.includes(t.id)} className="h-4 w-4 accent-brand-600" />
                {t.name.replace(/^Master BOQ: /, "")}
              </label>
            ))}
          </div>
        </fieldset>
      )}
    </div>
  );
}
