import Link from "@/components/link";
import type { ReactNode } from "react";
import { money0 } from "@/lib/format";

export type MiniRow = { key: string | number; href?: string; main: string; sub?: ReactNode; value?: number; side?: ReactNode };

/** A short titled list for the role dashboards (same look as the Owner's report lists). */
export function MiniList({ title, rows, empty }: { title: string; rows: MiniRow[]; empty?: string }) {
  return (
    <div className="rounded-xl border border-line">
      <h3 className="border-b border-line px-3 py-2 text-sm font-semibold text-ink">{title}</h3>
      {rows.length === 0 ? (
        <p className="px-3 py-3 text-sm text-ink-soft">{empty ?? "Nothing here right now."}</p>
      ) : (
        <ul className="divide-y divide-line">
          {rows.map((r) => (
            <li key={r.key} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
              <div className="min-w-0">
                {r.href ? <Link href={r.href} className="block truncate font-medium text-brand-700 hover:underline dark:text-brand-300">{r.main}</Link> : <span className="block truncate font-medium">{r.main}</span>}
                {r.sub && <span className="block truncate text-caption text-ink-soft">{r.sub}</span>}
              </div>
              {r.side !== undefined ? <span className="shrink-0 text-right text-caption">{r.side}</span> : r.value !== undefined && <span className="shrink-0 tabular-nums">{money0(r.value)}</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
