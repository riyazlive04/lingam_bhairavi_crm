import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { SETTINGS_FORM_IDLE, settingsFormFailure } from "@/app/(app)/settings/_lib/form-state";
import { UserError } from "@/app/(app)/projects/_lib/forms";

const Schema = z.object({
  bankIfsc: z.string().refine((g) => /^[A-Z]{4}0[A-Z0-9]{6}$/.test(g), "IFSC must look like SBIN0001234"),
});

describe("settingsFormFailure", () => {
  it("names the failing field and keeps the flash-style message", () => {
    const r = Schema.safeParse({ bankIfsc: "BAD" });
    const s = settingsFormFailure(SETTINGS_FORM_IDLE, r.error);
    expect(s).toEqual({ seq: 1, error: "bankIfsc: IFSC must look like SBIN0001234", field: "bankIfsc", fieldError: "IFSC must look like SBIN0001234" });
  });

  it("increments seq on every failure, even with the same message", () => {
    const e = new UserError("Nope");
    const a = settingsFormFailure(SETTINGS_FORM_IDLE, e);
    const b = settingsFormFailure(a, e);
    expect([a.seq, b.seq]).toEqual([1, 2]);
    expect(b).toEqual({ seq: 2, error: "Nope" });
  });

  it("never leaks unexpected error details", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const s = settingsFormFailure(undefined, new Error("relation settings does not exist"));
    expect(s).toEqual({ seq: 1, error: "Could not save. Please try again." });
    spy.mockRestore();
  });
});
