/** Type the rows of Form 3 (fire licence application) the survey does not know. Maintainer: Sirah Digital. */
import { notFound, redirect } from "next/navigation";
import { getDb } from "@/db";
import { requireUser } from "@/lib/auth";
import { canWrite } from "@/lib/rbac";
import { FORM3_MAX, FORM3_ROWS, type Form3Key, type Form3Row } from "@/lib/form3";
import { Field, Flash, Input, Textarea } from "@/components/ui";
import { FormFooter, FormPage, FormSection } from "@/components/patterns";
import { SubmitButton } from "@/components/submit-button";
import { saveForm3 } from "../../../actions";
import { loadForm3 } from "../../../_lib/form3";

export const metadata = { title: "Edit Form 3" };

/** Rows grouped under their S.No, one form section each. */
function sections(): { title: string; hint?: string; rows: Form3Row[] }[] {
  const out: { title: string; hint?: string; rows: Form3Row[] }[] = [];
  for (const r of FORM3_ROWS) {
    if (r.sno) out.push({ title: `${r.sno} ${r.label}`, hint: r.hint, rows: [] });
    if (r.key) out[out.length - 1].rows.push(r);
  }
  return out;
}

export default async function EditForm3Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ err?: string }> }) {
  const user = await requireUser("surveys", "surveys");
  if (!canWrite(user, "surveys")) redirect("/forbidden");
  const { id } = await params;
  const sid = Number(id);
  if (!Number.isInteger(sid) || sid <= 0) notFound();
  const sp = await searchParams;
  const db = await getDb();
  const data = await loadForm3(db, sid);
  if (!data) notFound();
  const { survey: s, values, prefill, saved, divisions } = data;

  const hintFor = (k: Form3Key) =>
    saved.has(k) ? (prefill[k] ? "Typed by hand. Clear it to go back to the survey's answer" : undefined)
      : prefill[k] ? "Filled from the survey" : undefined;

  return (
    <FormPage
      eyebrow={s.number}
      title="Fire licence application (Form 3)"
      subtitle="Rows the survey already knows are filled in. Type the rest as written on the building's papers; everything prints on the form exactly as typed."
      back={{ href: `/site-surveys/${sid}/form3`, label: "Form 3" }}
      notices={<Flash err={sp.err} />}
    >
      <form action={saveForm3} className="space-y-5">
        <input type="hidden" name="id" value={sid} />
        {sections().map((sec) => (
          <FormSection key={sec.title} title={sec.title} description={sec.hint} columns={1}>
            {sec.rows.map((r) => {
              const k = r.key!;
              return (
                <Field key={k} label={r.label} hint={hintFor(k)}>
                  <Textarea name={k} rows={k === "premises" || k === "installedEquipment" ? 3 : 1} maxLength={FORM3_MAX} defaultValue={values[k]} className="min-h-10" data-help={`form3-${k}`} />
                </Field>
              );
            })}
          </FormSection>
        ))}
        <FormSection title="Addressed to" description="Printed under the form as To, The Divisional Officer, Fire & Rescue Services, …" columns={1}>
          <Field label="Division" hint={`Pick from the list or type another. The default is ${prefill.division} (Settings › Documents)`}>
            <Input name="division" list="form3-divisions" maxLength={FORM3_MAX} defaultValue={values.division} data-help="form3-division" />
            <datalist id="form3-divisions">
              {divisions.map((d) => <option key={d} value={d} />)}
            </datalist>
          </Field>
        </FormSection>
        <FormFooter cancelHref={`/site-surveys/${sid}/form3`}>
          <SubmitButton pendingText="Saving…" data-help="form3-save">Save Form 3</SubmitButton>
        </FormFooter>
      </form>
    </FormPage>
  );
}
