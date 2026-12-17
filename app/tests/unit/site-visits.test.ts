import { describe, expect, it } from "vitest";
import {
  cleanMapLink, cleanSystems, linePct, mapsLinkFor, overallPct, overFitWarning, parseLatLng, rankEngineers, suggestProjectName,
} from "@/lib/site-visits";
import { checkUpload, isCad, sniffCad, sniffFile } from "@/lib/attachments";

const bytes = (s: string) => new Uint8Array(Buffer.from(s, "latin1"));

describe("site visits: engineer suggestion", () => {
  const engs = [
    { id: 1, name: "Arun", systems: ["fire_alarm"], openVisitsOnDay: 0 },
    { id: 2, name: "Bala", systems: ["fire_alarm", "pa_system"], openVisitsOnDay: 2 },
    { id: 3, name: "Chitra", systems: ["fire_alarm", "pa_system"], openVisitsOnDay: 0 },
    { id: 4, name: "Deepa", systems: [], openVisitsOnDay: 0 },
  ];
  it("puts the engineer who handles every system first, the lighter day breaking ties", () => {
    const r = rankEngineers(engs, ["fire_alarm", "pa_system"]);
    expect(r.map((e) => e.id)).toEqual([3, 2, 1, 4]);
    expect(r[0]).toMatchObject({ covers: true, match: 2 });
    expect(r[2]).toMatchObject({ covers: false, match: 1 });
  });
  it("with no systems ticked nobody 'covers', order is by load then name", () => {
    const r = rankEngineers(engs, []);
    expect(r.every((e) => !e.covers)).toBe(true);
    expect(r.map((e) => e.id)).toEqual([1, 3, 4, 2]);
  });
  it("keeps only known system keys", () => {
    expect(cleanSystems(["fire_alarm", "fire_alarm", "nope", "pa_system"])).toEqual(["fire_alarm", "pa_system"]);
  });
});

describe("site location", () => {
  it("builds a Google Maps link and validates coordinates", () => {
    expect(mapsLinkFor(12.9716, 77.5946)).toBe("https://www.google.com/maps?q=12.971600,77.594600");
    expect(parseLatLng("12.97161234", "77.5946")).toEqual({ lat: 12.971612, lng: 77.5946 });
    expect(parseLatLng("", "77")).toBeNull();
    expect(parseLatLng("95", "77")).toBeNull();
    expect(parseLatLng("abc", "77")).toBeNull();
  });
  it("keeps only http(s) map links", () => {
    expect(cleanMapLink("https://maps.app.goo.gl/abc")).toBe("https://maps.app.goo.gl/abc");
    expect(cleanMapLink("javascript:alert(1)")).toBeNull();
    expect(cleanMapLink("not a url")).toBeNull();
    expect(cleanMapLink("")).toBeNull();
  });
});

describe("fitting progress", () => {
  it("line and overall percentages, capped at 100", () => {
    expect(linePct({ qty: 10, fittedQty: 4 })).toBe(40);
    expect(linePct({ qty: 10, fittedQty: 15 })).toBe(100);
    expect(linePct({ qty: 0, fittedQty: 1 })).toBe(100);
    expect(overallPct([{ qty: 500, fittedQty: 500 }, { qty: 4, fittedQty: 0 }])).toBe(50);
    expect(overallPct([])).toBe(0);
  });
  it("warns only when fitted goes over the order", () => {
    expect(overFitWarning({ qty: 10, fittedQty: 10, uom: "Nos" })).toBeNull();
    expect(overFitWarning({ qty: 10, fittedQty: 12.5, uom: "Mtr" })).toMatch(/^Fitted 2\.5 Mtr more than ordered/);
  });
});

describe("project name suggestion (REQ-096)", () => {
  it("is Customer (System)", () => {
    expect(suggestProjectName("Srikam Hitech", ["hydrant_sprinkler"])).toBe("Srikam Hitech (Hydrant & Sprinkler)");
    expect(suggestProjectName("Srikam Hitech", ["fire_alarm", "pa_system"])).toBe("Srikam Hitech (Fire Alarm (FAS), PA / Voice Evacuation)");
    expect(suggestProjectName("Srikam Hitech", [])).toBe("Srikam Hitech");
  });
});

describe("CAD uploads", () => {
  const DWG = new Uint8Array([...bytes("AC1032"), 0, 0, 0, 0, 0, 0x1f]);
  const DXF = bytes("  0\r\nSECTION\r\n  2\r\nHEADER\r\n");
  const DXF_COMMENT = bytes("999\nmade by a CAD tool\n0\nSECTION\n2\nHEADER\n");
  const BIN_DXF = bytes("AutoCAD Binary DXF\r\n\x1a\x00");
  it("sniffs DWG and DXF from the bytes", () => {
    expect(sniffCad(DWG)).toBe("application/acad");
    expect(sniffCad(DXF)).toBe("application/dxf");
    expect(sniffCad(DXF_COMMENT)).toBe("application/dxf");
    expect(sniffCad(BIN_DXF)).toBe("application/dxf");
    expect(sniffCad(bytes("ACAD file"))).toBeNull();
    expect(sniffCad(bytes("hello SECTION"))).toBeNull();
    expect(sniffFile(DWG)).toBeNull();
  });
  it("only accepts CAD where it is allowed, and never treats it as an image", () => {
    expect(() => checkUpload(DWG)).toThrow(/Only PDF, JPEG, PNG or WebP/);
    expect(checkUpload(DWG, { cad: true })).toBe("application/acad");
    expect(checkUpload(DXF, { cad: true })).toBe("application/dxf");
    expect(() => checkUpload(bytes("MZ\x90\x00"), { cad: true })).toThrow(/DWG or DXF/);
    expect(isCad("application/dxf")).toBe(true);
    expect(isCad("image/png")).toBe(false);
  });
});
