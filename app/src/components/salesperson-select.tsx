/**
 * v9 salesperson: the optional "Salesperson" select on quotations, orders, proformas, invoices, cash bills and AMC
 * contracts (field name `salespersonId`, "" = not set). Plain markup, usable from server and client components.
 * Maintainer: Sirah Digital.
 */
import { Field, Select, buttonClass } from "@/components/ui";

export type SalespersonChoice = { id: number; name: string };

export function SalespersonSelect({ options, value, className, hint = "Optional. Reports can be filtered by salesperson" }: {
  options: SalespersonChoice[];
  value: number | null | undefined;
  className?: string;
  hint?: string;
}) {
  return (
    <Field label="Salesperson" hint={hint} className={className}>
      <Select name="salespersonId" defaultValue={value ? String(value) : ""} data-help="salesperson-select">
        <option value="">Not set</option>
        {options.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
      </Select>
    </Field>
  );
}

/** The salesperson filter for list and report filter bars (GET param `sp`: "", "none" or a user id). */
export function SalespersonFilter({ options, value, className }: { options: SalespersonChoice[]; value: string | number | null | undefined; className?: string }) {
  return (
    <Select name="sp" defaultValue={value == null ? "" : String(value)} aria-label="Salesperson" className={className} data-help="salesperson-filter">
      <option value="">All salespeople</option>
      <option value="none">Salesperson not set</option>
      {options.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
    </Select>
  );
}

/** Name of the salesperson with a small "Change" form under it (detail pages). Without `action` it only shows the name. */
export function SalespersonInline({ name, options, value, action, hidden }: {
  name: string | null | undefined;
  options: SalespersonChoice[];
  value: number | null | undefined;
  action?: (f: FormData) => Promise<void>;
  hidden: Record<string, string | number>;
}) {
  return (
    <span className="block">
      <span>{name ?? "Not set"}</span>
      {action && (
        <details className="mt-1">
          <summary className="cursor-pointer select-none text-caption font-medium text-brand-700 hover:underline dark:text-brand-300" data-help="salesperson-change">Change</summary>
          <form action={action} className="mt-2 grid gap-2">
            {Object.entries(hidden).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
            <SalespersonSelect options={options} value={value} hint="" />
            <button type="submit" className={buttonClass("secondary", "sm", "justify-self-start")}>Save salesperson</button>
          </form>
        </details>
      )}
    </span>
  );
}
