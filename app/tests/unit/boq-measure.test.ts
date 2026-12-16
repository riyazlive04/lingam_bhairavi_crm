import { describe, expect, it } from "vitest";
import { MEASURE_LATER, measuredRemark } from "@/lib/boq-measure";

describe("measuredRemark", () => {
  it("drops the to-be-measured note once a quantity is entered", () => {
    expect(measuredRemark(MEASURE_LATER, 1, 24)).toBeNull();
  });
  it("keeps the other parts of the remark", () => {
    expect(measuredRemark(`${MEASURE_LATER}; Subject to NBC Note 4`, 1, 6)).toBe("Subject to NBC Note 4");
  });
  it("keeps the note while the quantity is unchanged", () => {
    expect(measuredRemark(MEASURE_LATER, 1, 1)).toBe(MEASURE_LATER);
  });
  it("leaves other remarks alone", () => {
    expect(measuredRemark("Make: Safex", 1, 5)).toBe("Make: Safex");
    expect(measuredRemark(null, 1, 5)).toBeNull();
  });
});
