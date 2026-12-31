import type { MasterCodeConflict, MasterRow, MasterSheetInfo } from "@/lib/master-boq";

/** `oldCode`: the item code the row's part number replaces (an update with a new part number), else null */
export type MasterPreviewRow = MasterRow & { action: "new" | "update"; oldCode: string | null };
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
      counts: { create: number; update: number; priceChanges: number; archive: number; partNos: number; partNoConflicts: number };
      archives: { id: number; code: string; name: string }[];
      /** part numbers already used by another item: left unchanged */
      codeConflicts: MasterCodeConflict[];
    };
