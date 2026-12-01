/**
 * v3 help screens for the quotation estimate (client review 30 Nov 2026, topic 11). Maintainer: Sirah Digital.
 *
 * The estimate has no route of its own: it is the Estimate tab of /quotations/[id], whose help screen lives in
 * screens/sell-deliver.ts (one screen per route wins). Its topics are appended there:
 *   - quotations-estimate-negotiate: "See the estimate and how far you can negotiate"
 *   - quotations-recheck-prices:     "Re-check today's prices"
 * Add a screen here only if the estimate gets a brand-new route.
 */
import type { HelpScreen } from "../types";

export const estimateHelpScreens: HelpScreen[] = [];
