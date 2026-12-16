/**
 * Demo-mode answers for the pull collections, routed by collection id (the <ID> in the export request header).
 * Each pull module registers its own handlers in sim-<module>.ts. Handlers must be deterministic (stable GUIDs and
 * ALTERIDs derived from CRM data), so pulling twice changes nothing. Maintainer: Sirah Digital.
 */
import "server-only";
import type { DB } from "@/db";
import type { XNode } from "../xml";
import { mastersSimHandlers } from "./sim-masters";
import { purchasesSimHandlers } from "./sim-purchases";
import { salesSimHandlers } from "./sim-sales";
import { stockSimHandlers } from "./sim-stock";

/** Returns a full Tally export reply (ENVELOPE...). `root` is the parsed request. */
export type SimHandler = (db: DB, root: XNode) => Promise<string>;

export const PULL_SIM_HANDLERS: Record<string, SimHandler> = {
  ...mastersSimHandlers, ...salesSimHandlers, ...purchasesSimHandlers, ...stockSimHandlers,
};

export { simWrap } from "./sim-wrap";
