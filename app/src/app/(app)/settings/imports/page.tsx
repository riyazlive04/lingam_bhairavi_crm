import { sql } from "drizzle-orm";
import { getDb } from "@/db";
import { boqTemplateLines, boqTemplates, customers, items, vendors } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { LinkButton } from "@/components/ui";
import { MASTER_KINDS, MASTER_SPECS, isMasterKind } from "@/lib/master-import";
import { MasterImport } from "../_components/master-import";

export const metadata = { title: "Import masters" };
// a large items file can take a while to write
export const maxDuration = 60;

/** Settings › Imports: bulk import of customers, vendors, items with prices and BOQ templates from CSV or Excel. Admin only. */
export default async function ImportsPage({ searchParams }: { searchParams: Promise<{ kind?: string }> }) {
  await requireUser("settings", "imports");
  const sp = await searchParams;
  const kind = isMasterKind(sp.kind) ? sp.kind : "items";
  const db = await getDb();
  const n = async (t: typeof customers | typeof vendors | typeof items | typeof boqTemplates | typeof boqTemplateLines) =>
    Number((await db.select({ n: sql<number>`count(*)` }).from(t))[0]?.n ?? 0);
  const counts = {
    customers: `${await n(customers)} customers`,
    vendors: `${await n(vendors)} vendors`,
    items: `${await n(items)} items`,
    boq: `${await n(boqTemplates)} templates with ${await n(boqTemplateLines)} lines`,
  };

  return (
    <div className="space-y-6">
      <nav aria-label="What to import" className="flex flex-wrap gap-2">
        {MASTER_KINDS.map((k) => (
          <LinkButton key={k} href={`/settings/imports?kind=${k}`} variant={k === kind ? "primary" : "secondary"} size="sm" aria-current={k === kind ? "page" : undefined}>
            {MASTER_SPECS[k].title}
          </LinkButton>
        ))}
      </nav>
      <MasterImport key={kind} kind={kind} counts={counts[kind]} />
      <ColumnGuide kind={kind} />
    </div>
  );
}

function ColumnGuide({ kind }: { kind: (typeof MASTER_KINDS)[number] }) {
  const spec = MASTER_SPECS[kind];
  return (
    <section className="rounded-2xl border border-line bg-surface p-4 text-sm shadow-sm sm:p-5">
      <h2 className="mb-2 font-semibold">Columns</h2>
      <p className="mb-3 text-ink-soft">Column names are matched loosely (for example Mobile for Phone, Brand for Make). Extra columns are ignored.</p>
      <ul className="grid gap-x-6 gap-y-1 sm:grid-cols-2">
        {spec.cols.map((c) => (
          <li key={c.key}><span className="font-medium">{c.label}</span>{c.required ? " (required)" : c.requiredNew ? " (needed for new)" : ""}{c.hint && !c.required ? <span className="text-ink-soft">: {c.hint}</span> : null}</li>
        ))}
      </ul>
    </section>
  );
}
