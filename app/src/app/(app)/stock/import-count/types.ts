import type { CountSheetInfo } from "@/lib/stock-count";
import type { CountPreview } from "@/lib/stock-count-server";

export type CountPreviewState =
  | { status: "idle" }
  | { status: "error"; message: string }
  | ({
      status: "ready";
      fileName: string;
      date: string;
      /** may add the unmatched rows as new items (item master write) */
      canCreate: boolean;
      sheets: CountSheetInfo[];
      warnings: string[];
    } & CountPreview);
