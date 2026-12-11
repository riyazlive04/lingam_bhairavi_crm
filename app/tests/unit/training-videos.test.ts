import { describe, expect, it } from "vitest";
import { stepSeconds, wrap } from "../../scripts/make-videos.mjs";
import { TRAINING_VIDEOS } from "@/content/help/videos.generated";
import { ROLES } from "@/lib/constants";

describe("training-videos", () => {
  it("AC3: a caption keeps every word of the step, wrapped to the width", () => {
    const text = "Type the phone number. You are warned if it matches a customer or an open lead.";
    const out: string = wrap(text, 40);
    expect(out.split("\n").every((l) => l.length <= 40)).toBe(true);
    expect(out.replace(/\n/g, " ")).toBe(text);
    expect(wrap("Short.", 78)).toBe("Short.");
  });

  it("gives each step time to read: longer text stays longer, within bounds", () => {
    expect(stepSeconds("Click Save.")).toBeCloseTo(1.8 + 1.6);
    expect(stepSeconds("word ".repeat(200))).toBeCloseTo(4.2 + 1.6);
    expect(stepSeconds("one two three four five six seven eight nine ten")).toBeGreaterThan(stepSeconds("Click Save."));
  });

  it("AC1: one video per role, each with its file, poster and task list", () => {
    // v5 roles (operations, coordinator) have a written SOP but no video yet; the welcome shows the SOP only
    const V5_NO_VIDEO_YET = ["operations", "coordinator"];
    expect(TRAINING_VIDEOS.map((v) => v.role).sort()).toEqual(Object.keys(ROLES).filter((r) => !V5_NO_VIDEO_YET.includes(r)).sort());
    for (const v of TRAINING_VIDEOS) {
      expect(v.src).toBe(`/help/videos/${v.role}.mp4`);
      expect(v.poster).toBe(`/help/videos/${v.role}.jpg`);
      expect(v.tasks.length).toBeGreaterThanOrEqual(5);
      expect(v.seconds).toBeGreaterThan(60);
      expect(v.bytes).toBeLessThan(10 * 1024 * 1024);
    }
  });
});
