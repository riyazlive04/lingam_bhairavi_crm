import type { MasterRow, MasterSheetInfo } from "@/lib/master-boq";

export type MasterPreviewRow = MasterRow & { action: "new" | "update" };
export type MasterPreviewState =
  | { status: "idle" }
  | { status: "error"; message: string }
  | {
      status: "ready";
      fileName: string;
      replace: boolean;
      sheets: MasterSheetInfo[];
      warnings: string[];
      rows: MasterPreviewRow[];
      counts: { create: number; update: number; priceChanges: number; archive: number };
      archives: { id: number; code: string; name: string }[];
    };
