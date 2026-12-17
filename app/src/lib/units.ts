/**
 * Units of measure (UOM). Units stay free text, but lump sum is one unit everywhere:
 * "LS", "L.S.", "Lump sum" and "Lumpsum" are stored as "LS" and printed as "Lump sum" with quantity 1.
 */

export const LUMP_SUM_UOM = "LS";

/** Suggestions offered wherever a unit is typed (items, quotation lines, BOQ templates). */
export const COMMON_UOMS: readonly { value: string; label: string }[] = [
  { value: "Nos", label: "Numbers" },
  { value: "Rmt", label: "Running metre" },
  { value: "Mtr", label: "Metre" },
  { value: "Set", label: "Set" },
  { value: "Lot", label: "Lot" },
  { value: "Job", label: "Job" },
  { value: "Kg", label: "Kilogram" },
  { value: "Ltr", label: "Litre" },
  { value: "Sqm", label: "Square metre" },
  { value: "Pair", label: "Pair" },
  { value: LUMP_SUM_UOM, label: "Lump sum" },
];

const LUMP = /^(ls|l\.\s*s\.?|lump\s*-?\s*sum|lumpsum)$/i;

export function isLumpSumUom(uom: string | null | undefined): boolean {
  return LUMP.test(String(uom ?? "").trim());
}

/** Trimmed unit; any spelling of lump sum becomes "LS"; blank becomes `fallback`. */
export function normalizeUom(uom: string | null | undefined, fallback = "Nos"): string {
  const s = String(uom ?? "").trim();
  if (!s) return fallback;
  return LUMP.test(s) ? LUMP_SUM_UOM : s;
}

/** What a customer copy prints for the unit. */
export function uomLabel(uom: string | null | undefined): string {
  return isLumpSumUom(uom) ? "Lump sum" : String(uom ?? "");
}

/** A lump-sum line always carries quantity 1 (a quantity of 0 still means "not in the scope"). */
export function lumpSumQty(uom: string | null | undefined, qty: number): number {
  return isLumpSumUom(uom) && qty > 0 ? 1 : qty;
}
