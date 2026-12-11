/**
 * v5 price controls on the item page: price category and an optional floor override. Owner (admin) only; the
 * caller renders it only for admin so floor figures never reach other roles. Maintainer: Sirah Digital.
 */
import { asc } from "drizzle-orm";
import { ShieldCheck } from "lucide-react";
import type { DB } from "@/db";
import { priceCategories } from "@/db/schema";
import { Field, Input, Select } from "@/components/ui";
import { SectionCard } from "@/components/patterns";
import { SubmitButton } from "@/components/submit-button";
import { money, pct } from "@/lib/format";
import { lineFloorRate, resolveFloorPct } from "@/lib/price-controls";
import { setItemPriceCategory } from "../../quotations/pricing-actions";

export async function PriceCategoryCard({ db, item, cost }: {
  db: DB;
  item: { id: number; categoryId: number | null; floorMarkupPct: number | null };
  /** latest cost per unit (rule 1) */
  cost: number;
}) {
  const cats = await db.select().from(priceCategories).orderBy(asc(priceCategories.sortOrder), asc(priceCategories.name));
  const cat = cats.find((c) => c.id === item.categoryId);
  const floorPct = resolveFloorPct(item.floorMarkupPct, cat?.active ? cat.floorMarkupPct : null);
  const floor = lineFloorRate(cost, floorPct);
  return (
    <div data-help="item-price-category">
      <SectionCard title="Price category and floor" icon={ShieldCheck} description="Internal only. A quotation line below its floor cannot be sent.">
        <form action={setItemPriceCategory} className="space-y-3">
          <input type="hidden" name="itemId" value={item.id} />
          <Field label="Price category">
            <Select name="categoryId" defaultValue={item.categoryId ?? ""}>
              <option value="">No category</option>
              {cats.map((c) => (
                <option key={c.id} value={c.id} disabled={!c.active && c.id !== item.categoryId}>
                  {c.name} (markup {c.markupPct}%, floor {c.floorMarkupPct}%){c.active ? "" : " (inactive)"}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Floor markup override (%)" hint="Blank = use the category floor">
            <Input type="number" name="floorMarkupPct" min={0} max={500} step="0.1" inputMode="decimal" className="text-right" defaultValue={item.floorMarkupPct ?? ""} />
          </Field>
          <p className="text-caption text-ink-soft">
            {floor != null ? <>Floor now {money(floor)} per unit ({pct(floorPct ?? 0)} over {money(cost)}).</> : "No floor: choose a category or set an override."}
          </p>
          <SubmitButton size="sm" pendingText="Saving…">Save price category</SubmitButton>
        </form>
      </SectionCard>
    </div>
  );
}
