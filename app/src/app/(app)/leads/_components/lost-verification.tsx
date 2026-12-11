/** v5 lost verification: status badge, the verify form and the panel shown on a lost lead or quotation. */
import { ShieldCheck } from "lucide-react";
import { eq } from "drizzle-orm";
import type { DB } from "@/db";
import { leads, quotations, users } from "@/db/schema";
import type { Role } from "@/lib/constants";
import { canVerifyLost } from "@/lib/rbac";
import { Field, Select, Textarea } from "@/components/ui";
import { SectionCard, StatusPill, type StatusSemantic } from "@/components/patterns";
import { SubmitButton } from "@/components/submit-button";
import { fmtDateTime } from "@/lib/format";
import { verifyLost } from "../lost-actions";

export const LOST_VERIFICATION_LABEL: Record<string, string> = { pending: "Loss not verified yet", verified: "Loss verified", exception: "Loss exception" };
const SEMANTIC: Record<string, StatusSemantic> = { pending: "warning", verified: "success", exception: "danger" };

export function LostVerificationBadge({ status }: { status: string | null | undefined }) {
  if (!status) return null;
  return <StatusPill semantic={SEMANTIC[status] ?? "neutral"} label={LOST_VERIFICATION_LABEL[status] ?? status} />;
}

export function LostVerifyForm({ entity, id, back, idPrefix }: { entity: "lead" | "quotation"; id: number; back: string; idPrefix: string }) {
  return (
    <form action={verifyLost} className="space-y-3">
      <input type="hidden" name="entity" value={entity} />
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="back" value={back} />
      <div className="grid gap-3 sm:grid-cols-[12rem_1fr]">
        <Field label="What you found" required>
          <Select id={`${idPrefix}-decision`} name="decision" defaultValue="verified" required className="h-11 sm:h-9.5">
            <option value="verified">Verified: really lost</option>
            <option value="exception">Exception: does not match</option>
          </Select>
        </Field>
        <Field label="Note" required hint="What the customer told you on the call.">
          <Textarea id={`${idPrefix}-note`} name="note" required minLength={3} maxLength={1000} rows={2}
            placeholder="e.g. Customer confirmed they ordered from another vendor at a lower price" />
        </Field>
      </div>
      <div className="flex justify-end">
        <SubmitButton pendingText="Saving…" className="w-full sm:w-auto">Save verification</SubmitButton>
      </div>
    </form>
  );
}

/** Shown on a lost lead or quotation (loads its own row). Verifiers (coordinator, operations, owner) get the form. */
export async function LostVerificationPanel({ db, entity, id, role, back }: { db: DB; entity: "lead" | "quotation"; id: number; role: Role; back: string }) {
  const cols = (t: typeof leads | typeof quotations) => ({
    status: t.lostVerificationStatus, note: t.lostVerificationNote, verifiedAt: t.lostVerifiedAt, verifiedBy: users.name,
  });
  const [row] = entity === "lead"
    ? await db.select(cols(leads)).from(leads).leftJoin(users, eq(users.id, leads.lostVerifiedBy)).where(eq(leads.id, id)).limit(1)
    : await db.select(cols(quotations)).from(quotations).leftJoin(users, eq(users.id, quotations.lostVerifiedBy)).where(eq(quotations.id, id)).limit(1);
  if (!row?.status) return null;
  const { status, note, verifiedAt, verifiedBy } = row;
  const canVerify = canVerifyLost(role);
  const decided = status !== "pending";
  return (
    <SectionCard id="lost-verification" title="Lost verification" icon={ShieldCheck}
      description={decided ? undefined : "An independent check by the coordinator, operations or the owner. Sales cannot verify its own loss."}
      actions={<LostVerificationBadge status={status} />}>
      <div className="space-y-3 text-sm">
        {decided && (
          <p className="text-ink">
            {note && <span className="whitespace-pre-line">{note}</span>}
            <span className="mt-1 block text-caption text-ink-soft">{verifiedBy ?? "Someone"}{verifiedAt ? `, ${fmtDateTime(verifiedAt)}` : ""}</span>
          </p>
        )}
        {canVerify && (status === "pending" || status === "exception") && (
          decided
            ? <details className="rounded-xl border border-line"><summary className="cursor-pointer px-3 py-2 font-medium text-brand-700 dark:text-brand-300">Change the decision</summary><div className="border-t border-line p-3"><LostVerifyForm entity={entity} id={id} back={back} idPrefix={`lv-${entity}-${id}`} /></div></details>
            : <LostVerifyForm entity={entity} id={id} back={back} idPrefix={`lv-${entity}-${id}`} />
        )}
        {!canVerify && status === "pending" && <p className="text-ink-soft">Waiting for the coordinator to call the customer.</p>}
      </div>
    </SectionCard>
  );
}
