/**
 * Chakraa Fire logo in the footer of every printed page (owner, 17 Dec 2026). On paper it is fixed to the bottom of
 * each page, inside the 12 mm page padding, so it repeats on every page; on screen it sits under the sheet.
 */
export function PrintFooterLogo() {
  // eslint-disable-next-line @next/next/no-img-element -- bundled brand file, printed
  return <img className="print-foot-logo" src="/brand/chakraa-fire.png" alt="Chakraa Fire" />;
}
