/** v6: BOQ lines loaded from a category come in at quantity 1 with this remark until the engineer measures them. */
export const MEASURE_LATER = "Quantity to be measured";

/**
 * The remark to keep on a BOQ line after the engineer saves it. Once a quantity has been entered (it differs from the
 * stored one), the "to be measured" note is stale, so it is taken out; any other remark text is kept.
 */
export function measuredRemark(remark: string | null, oldQty: number, newQty: number): string | null {
  if (!remark || newQty === oldQty || !remark.includes(MEASURE_LATER)) return remark;
  const rest = remark.split(";").map((s) => s.trim()).filter((s) => s && s !== MEASURE_LATER).join("; ");
  return rest || null;
}
