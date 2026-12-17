/**
 * Installation and commissioning charges (REQ-121, client review 16 Dec): painting, electrical cabling, testing and
 * commissioning, manpower and transport, quoted in a BOQ section of their own.
 *
 * They are service lines: free-text lines with no item link, so they are never bought, stocked or reserved
 * (What to buy, stock reservations and purchase orders only look at lines linked to an item). The charge goes in the
 * Erection rate (installation work), so it prints in the Erection column with the section's own total, and it is
 * carried to the order and the invoice like any other line (rate = supply + erection).
 * Pure helpers (no database), shared by the quotation editor and the BOQ template editor.
 */

/** Section name for the charges. Printed as its own section with its own total. */
export const INSTALL_SECTION = "Installation and Commissioning";

export type InstallLine = { description: string; uom: string };

/** The ready lines. Quantity and rate are filled per job; lines left at quantity 0 are not saved. */
export const INSTALL_LINES: readonly InstallLine[] = [
  { description: "Painting of pipes, supports and fittings (primer and two coats of enamel)", uom: "Sqm" },
  { description: "Electrical cabling and power connections for pumps, panels and devices", uom: "Rmt" },
  { description: "Testing and commissioning of the complete system, with handover", uom: "Lot" },
  { description: "Manpower for installation (skilled and helpers)", uom: "Job" },
  { description: "Transport, loading and unloading of materials to site", uom: "Lot" },
];

const norm = (s: string | null | undefined) => String(s ?? "").trim().replace(/\s+/g, " ").toLowerCase();

/** True for the installation and commissioning section (case and spacing ignored). */
export function isInstallSection(section: string | null | undefined): boolean {
  return norm(section) === norm(INSTALL_SECTION);
}

/**
 * The ready lines not yet in the installation section of `existing`, so pressing the button twice adds nothing twice.
 * A line already there with the same description (case and spacing ignored) counts as present.
 */
export function missingInstallLines(existing: readonly { section: string | null; description: string }[]): InstallLine[] {
  const have = new Set(existing.filter((l) => isInstallSection(l.section)).map((l) => norm(l.description)));
  return INSTALL_LINES.filter((l) => !have.has(norm(l.description)));
}
