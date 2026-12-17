import { notFound, redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { boqTemplates } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { unlinkedWithSuggestions } from "@/lib/boq-link";
import { canWrite } from "@/lib/rbac";
import { Flash, Input, Select } from "@/components/ui";
import { Callout, FormFooter, FormPage, SectionCard } from "@/components/patterns";
import { SubmitButton } from "@/components/submit-button";
import { saveTemplateLinks } from "../../link-actions";

export const metadata = { title: "Link lines to items" };
export const maxDuration = 60;

export default async function LinkLinesPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ err?: string }> }) {
  const user = await requireUser("boq");
  if (!canWrite(user.role, "boq")) redirect("/forbidden");
  const { id: idStr } = await params;
  const id = Number(idStr);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const sp = await searchParams;
  const db = await getDb();
  const [t] = await db.select({ id: boqTemplates.id, name: boqTemplates.name }).from(boqTemplates).where(eq(boqTemplates.id, id));
  if (!t) notFound();
  const lines = await unlinkedWithSuggestions(db, id);
  const canCreate = canWrite(user.role, "items");
  const picked = lines.filter((l) => l.pick != null).length;
  const action = saveTemplateLinks.bind(null, id);

  return (
    <FormPage width="wide" title="Link lines to items" eyebrow={t.name}
      subtitle="A linked line brings the item's cost, stock and budget into every quotation made from this template. Free text lines are priced by hand."
      back={{ href: `/boq-templates/${id}`, label: "Back to template" }}
      notices={<>
        <Flash err={sp.err} />
        {lines.length > 0 && (
          <Callout tone="info" title={`${lines.length} free text line${lines.length === 1 ? "" : "s"}, ${picked} with a clear match already chosen`}>
            Check each choice before saving. Where two makes of the same item fit equally, nothing is chosen for you.
            {canCreate ? " Pick \"Make a new item from this line\" when the item is not in the master yet; it gets an ITM code and you can add its price later." : " Ask an admin or purchase to add items that are not in the master yet."}
          </Callout>
        )}
      </>}
    >
      {lines.length === 0 ? (
        <SectionCard title="All lines are linked" empty="Every line in this template is linked to the item master." />
      ) : (
        <form action={action}>
          <input type="hidden" name="ids" value={lines.map((l) => l.id).join(",")} />
          <SectionCard title="Free text lines" count={lines.length} flush>
            <ul className="divide-y divide-line">
              {lines.map((l) => (
                <li key={l.id} className="grid gap-3 px-4 py-3 lg:grid-cols-[minmax(0,1fr)_22rem]">
                  <div className="min-w-0">
                    <p className="text-caption text-ink-faint">
                      {l.boqRef && <span className="mr-2 font-mono">{l.boqRef}</span>}{l.section}{l.section ? " · " : ""}{l.uom}
                    </p>
                    <p className="line-clamp-3 whitespace-pre-line text-body" title={l.description}>{l.description}</p>
                  </div>
                  <div className="space-y-2">
                    <label className="sr-only" htmlFor={`c_${l.id}`}>Item for line {l.boqRef ?? l.id}</label>
                    <Select id={`c_${l.id}`} name={`c_${l.id}`} defaultValue={l.pick != null ? String(l.pick) : ""}>
                      <option value="">Leave as free text</option>
                      {l.suggestions.map((s) => (
                        <option key={s.item.id} value={s.item.id}>
                          {s.item.code} · {s.item.name}{s.item.make && !s.item.name.includes(s.item.make) ? `, ${s.item.make}` : ""} ({Math.round(s.score * 100)}% match)
                        </option>
                      ))}
                      {canCreate && <option value="new">Make a new item from this line</option>}
                    </Select>
                    <label className="sr-only" htmlFor={`code_${l.id}`}>Or item code</label>
                    <Input id={`code_${l.id}`} name={`code_${l.id}`} placeholder="Or type an item code" maxLength={40} autoCapitalize="characters" className="font-mono" />
                    {l.suggestions.length === 0 && <p className="text-caption text-ink-faint">No close match in the item master.</p>}
                  </div>
                </li>
              ))}
            </ul>
          </SectionCard>
          <FormFooter cancelHref={`/boq-templates/${id}`} note="A typed item code wins over the choice in the list.">
            <SubmitButton pendingText="Saving…">Save links</SubmitButton>
          </FormFooter>
        </form>
      )}
    </FormPage>
  );
}
