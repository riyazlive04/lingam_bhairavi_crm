import type { PriceListMatch, PriceListMiss } from "@/lib/purchasing";

/** Step 1 of the price list upload (preview); step 2 posts `matched` back and it is checked again. */
export type PriceListPreviewState =
  | { status: "idle" }
  | { status: "error"; message: string }
  | {
      status: "ready";
      fileName: string;
      sheet: string;
      matched: PriceListMatch[];
      unmatched: PriceListMiss[];
      /** rows skipped while reading (no rate, bad lead time) */
      problems: string[];
      /** the same item more than once: the later row is used */
      duplicates: number;
    };
