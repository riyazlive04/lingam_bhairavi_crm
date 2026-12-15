import { describe, expect, it } from "vitest";
import { isStaleBuildError } from "@/components/error-screen";

describe("error screen: page files from an older deploy", () => {
  it("recognises chunk load failures from each browser", () => {
    const chunk = new Error("Loading chunk 4321 failed.\n(error: https://lingam.sirahagents.com/_next/static/chunks/4321.js)");
    chunk.name = "ChunkLoadError";
    expect(isStaleBuildError(chunk)).toBe(true);
    expect(isStaleBuildError({ message: "Loading CSS chunk app-layout failed" })).toBe(true);
    expect(isStaleBuildError({ message: "Failed to fetch dynamically imported module: /_next/static/chunks/x.js" })).toBe(true); // Chrome
    expect(isStaleBuildError({ message: "Importing a module script failed." })).toBe(true); // Safari
    expect(isStaleBuildError({ message: "error loading dynamically imported module" })).toBe(true); // Firefox
  });
  it("leaves real errors to the error screen", () => {
    expect(isStaleBuildError(new TypeError("Cannot read properties of undefined (reading 'map')"))).toBe(false);
    expect(isStaleBuildError(null)).toBe(false);
  });
});
