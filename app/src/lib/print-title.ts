/**
 * Browser tab and "Save as PDF" name of a print page: just the document number ("LBE/Q/2026-27/0023"), falling
 * back to the page's plain title. Maintainer: Sirah Digital.
 */
import type { Metadata } from "next";

export async function printTitle(fallback: string, load: () => Promise<string | null | undefined>): Promise<Metadata> {
  try {
    const n = await load();
    return { title: n ? { absolute: n } : fallback };
  } catch {
    return { title: fallback };
  }
}
