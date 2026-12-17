/** Why a quotation or lead was lost (REQ-077). Older records keep their free-text reason with no category (shown as Other). */

export const LOST_CATEGORIES = ["price_cost", "delivery_time", "competitor", "not_interested", "project_dropped", "other"] as const;
export type LostCategory = (typeof LOST_CATEGORIES)[number];

export const LOST_CATEGORY_LABEL: Record<LostCategory, string> = {
  price_cost: "Price or cost",
  delivery_time: "Delivery time",
  competitor: "Went with a competitor",
  not_interested: "Customer not interested",
  project_dropped: "Project dropped",
  other: "Other",
};

export function parseLostCategory(v: unknown): LostCategory | null {
  return typeof v === "string" && (LOST_CATEGORIES as readonly string[]).includes(v) ? (v as LostCategory) : null;
}

/** Label for a saved category; null (legacy free-text reasons) reads as Other. */
export function lostCategoryLabel(v: string | null | undefined): string {
  const c = parseLostCategory(v);
  return c ? LOST_CATEGORY_LABEL[c] : LOST_CATEGORY_LABEL.other;
}

/** Demo data only: a category for a sample reason sentence (null when there is no reason). */
export function guessLostCategory(reason: string | null | undefined): LostCategory | null {
  if (!reason) return null;
  const r = reason.toLowerCase();
  if (/competitor|another vendor|other vendor/.test(r)) return /price|cheap|%/.test(r) ? "price_cost" : "competitor";
  if (/price|cost|cheap|budget/.test(r)) return "price_cost";
  if (/defer|dropped|cancel|on hold/.test(r)) return "project_dropped";
  if (/deliver|time|late/.test(r)) return "delivery_time";
  if (/not interested|no response/.test(r)) return "not_interested";
  return "other";
}
