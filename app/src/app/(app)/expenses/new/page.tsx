import { getDb } from "@/db";
import { getActiveCompany } from "@/lib/active-company";
import { requireUser } from "@/lib/auth";
import { EXPENSE_CATEGORIES } from "@/lib/constants";
import { addDays, todayIST } from "@/lib/format";
import { parseTargetKey, targetKey } from "@/lib/expense-targets";
import { bookableTargets, presetTarget, targetLabels } from "@/lib/expense-targets-server";
import { Flash } from "@/components/ui";
import { FormPage } from "@/components/patterns";
import { VoucherForm } from "../_components/voucher-form";
import { saveExpense } from "../actions";

export default async function NewExpensePage({ searchParams }: { searchParams: Promise<{ projectId?: string; target?: string; ok?: string; err?: string }> }) {
  const user = await requireUser("expenses");
  const sp = await searchParams;
  const db = await getDb();
  const targets = await bookableTargets(db, await getActiveCompany(user)); // v7: active company
  // ?target=p:12 | o:3 | a:5 | s:9 from a record's "Add expense"; ?projectId= kept for older links
  const asked = parseTargetKey(sp.target) ?? (Number(sp.projectId) > 0 ? { kind: "project" as const, id: Number(sp.projectId) } : null);
  const preset = await presetTarget(db, asked);
  const key = preset ? targetKey(preset.target) : null;
  // a record outside today's list (another company, a finished project) is still shown when opened from it
  if (preset && key && key !== "overhead" && !targets.some((t) => t.key === key)) {
    const label = (await targetLabels(db, [preset.target])).get(key);
    if (label) targets.unshift({ key, kind: preset.target.kind, label });
  }
  const offered = key && (key === "overhead" || targets.some((t) => t.key === key));
  return (
    <FormPage width="narrow" title="New expense voucher" subtitle="Enter it the same day. Once approved, the amount goes into the cost of the project, order, AMC contract or service call it is for."
      back={{ href: "/expenses", label: "Expenses" }} notices={<Flash ok={sp.ok} err={sp.err} />}>
      <VoucherForm
        cancelHref="/expenses"
        action={saveExpense}
        targets={targets.map((t) => ({ key: t.key, label: t.label }))}
        presetTarget={offered && key ? key : undefined}
        note={preset?.movedFrom ? `Order ${preset.movedFrom} is part of a project, so its expenses go on the project's cost.` : undefined}
        categories={EXPENSE_CATEGORIES}
        maxDate={addDays(todayIST(), 1)}
        initial={{
          date: todayIST(), category: "", amount: "", paidTo: "", billRef: "", description: "",
          allocations: offered && key ? [{ target: key, amount: 0 }] : [],
        }}
      />
    </FormPage>
  );
}
