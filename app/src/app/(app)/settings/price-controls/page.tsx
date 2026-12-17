import { asc } from "drizzle-orm";
import { getDb } from "@/db";
import { priceCategories } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { getPricingSettings } from "@/lib/pricing";
import { Field, Flash, Input } from "@/components/ui";
import { FormFooter, FormSection } from "@/components/patterns";
import { SubmitButton } from "@/components/submit-button";
import { saveDiscountPolicy, savePriceCategory } from "../../quotations/pricing-actions";

export const metadata = { title: "Price controls" };

/**
 * v5 price controls (Quotation Reference Pack, page 5): discount authority, the sales kill-switch, the project floor
 * inputs and the price categories (starting markup and floor markup). Owner (admin) only.
 */
export default async function PriceControlsPage({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  await requireUser("settings", "priceControls");
  const sp = await searchParams;
  const db = await getDb();
  const [pricing, cats] = await Promise.all([
    getPricingSettings(db),
    db.select().from(priceCategories).orderBy(asc(priceCategories.sortOrder), asc(priceCategories.name)),
  ]);
  const t = pricing.discountTiers;
  const num = "text-right";

  return (
    <div className="space-y-8">
      <Flash ok={sp.ok} err={sp.err} />

      <form action={saveDiscountPolicy} data-help="settings-discount-policy" className="space-y-4">
        <FormSection title="Discount authority" columns={3}
          description="Highest discount each role may give or approve on their own. Anything above the owner limit, or a price below a line floor or the project floor, goes to the owner, who can approve it after confirming a warning. Nothing is blocked once the owner approves.">
          <Field label="Sales, up to (%)"><Input type="number" name="sales" min={0} max={100} step="0.1" required inputMode="decimal" className={num} defaultValue={t.sales} /></Field>
          <Field label="Operations, up to (%)"><Input type="number" name="operations" min={0} max={100} step="0.1" required inputMode="decimal" className={num} defaultValue={t.operations} /></Field>
          <Field label="Owner, up to (%)"><Input type="number" name="owner" min={0} max={100} step="0.1" required inputMode="decimal" className={num} defaultValue={t.owner} /></Field>
          <label className="flex items-start gap-2 text-sm text-ink sm:col-span-3">
            <input type="checkbox" name="salesDiscountEnabled" defaultChecked={pricing.salesDiscountEnabled} className="mt-1" />
            <span>
              <span className="font-medium">Sales may give discounts on their own</span>
              <span className="block text-caption text-ink-soft">Untick to switch off sales discount authority entirely (for example if diversion is suspected). Every discount then needs operations or the owner.</span>
            </span>
          </label>
        </FormSection>
        <FormSection title="Project floor" description="Project floor = (total cost + fixed overhead) / (1 - target margin). A quotation can override both.">
          <Field label="Target margin (%)"><Input type="number" name="targetMarginPct" min={0} max={90} step="0.1" required inputMode="decimal" className={num} defaultValue={pricing.targetMarginPct} /></Field>
          <Field label="Default fixed overhead (₹)" hint="Overhead and risk allowance added to a new quotation's cost">
            <Input type="number" name="defaultFixedOverhead" min={0} step="1" required inputMode="decimal" className={num} defaultValue={pricing.defaultFixedOverhead} />
          </Field>
        </FormSection>
        <FormFooter><SubmitButton pendingText="Saving…">Save discount policy</SubmitButton></FormFooter>
      </form>

      <section className="space-y-3" data-help="settings-price-categories">
        <div>
          <h2 className="font-display text-heading font-semibold text-ink">Price categories</h2>
          <p className="text-sm text-ink-soft">Starting markup and floor markup over landed cost. Line floor = cost × (1 + floor %). An item can override the floor on its own page.</p>
        </div>
        <ul className="space-y-2">
          {cats.map((c) => (
            <li key={c.id}>
              <CategoryForm c={c} />
            </li>
          ))}
          <li><CategoryForm /></li>
        </ul>
      </section>
    </div>
  );
}

function CategoryForm({ c }: { c?: typeof priceCategories.$inferSelect }) {
  const num = "text-right";
  return (
    <form action={savePriceCategory} className="grid gap-3 rounded-xl border border-line bg-surface p-3 sm:grid-cols-[minmax(0,2fr)_repeat(3,minmax(0,1fr))_auto_auto] sm:items-end">
      {c && <input type="hidden" name="categoryId" value={c.id} />}
      <Field label={c ? "Category" : "New category"}><Input name="name" required minLength={2} maxLength={120} defaultValue={c?.name ?? ""} /></Field>
      <Field label="Markup %"><Input type="number" name="markupPct" min={0} max={500} step="0.1" required inputMode="decimal" className={num} defaultValue={c?.markupPct ?? ""} /></Field>
      <Field label="Floor %"><Input type="number" name="floorMarkupPct" min={0} max={500} step="0.1" required inputMode="decimal" className={num} defaultValue={c?.floorMarkupPct ?? ""} /></Field>
      <Field label="Order"><Input type="number" name="sortOrder" min={0} max={9999} step={1} inputMode="numeric" className={num} defaultValue={c?.sortOrder ?? 0} /></Field>
      <label className="flex items-center gap-2 pb-2 text-sm text-ink"><input type="checkbox" name="active" defaultChecked={c?.active ?? true} /> Active</label>
      <SubmitButton variant={c ? "secondary" : "primary"} size="sm" pendingText="Saving…">{c ? "Save" : "Add"}</SubmitButton>
    </form>
  );
}
