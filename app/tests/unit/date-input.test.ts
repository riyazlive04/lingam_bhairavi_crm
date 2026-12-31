import { describe, expect, it } from "vitest";
import { isPartialDate } from "@/lib/date-input";

describe("isPartialDate", () => {
  it("treats the years Chrome sends while typing as partial", () => {
    for (const v of ["0002-12-31", "0020-12-31", "0202-12-31", "1899-01-01"]) expect(isPartialDate(v)).toBe(true);
  });
  it("accepts full dates and a cleared box", () => {
    for (const v of ["2026-12-31", "1900-01-01", ""]) expect(isPartialDate(v)).toBe(false);
  });
});
