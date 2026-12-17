import "server-only";
import { followupAgent, marginGuardAgent, quoteExpiryAgent } from "./sales";
import { lowStockAgent, pendingDeliveryAgent, refillDueAgent, stalePriceAgent } from "./operations";
import { payablesAgent, receivablesAgent } from "./finance";
import { dataHygieneAgent, projectBudgetAgent } from "./hygiene";
import { amcServiceAgent } from "./service";
import { leadFollowupAgent } from "./leads";
import { securityCheckAgent } from "./security";
import { stockShortfallAgent } from "./advisor";
import { controlAgent } from "./control"; // v5 discount & loss watch
import { rateWatchAgent } from "./rate-watch"; // 16 Dec: unusual rates for a customer
import { tallyConnectorAgent } from "./tally-connector"; // 17 Dec: Tally PC offline
import type { Agent } from "./types";

/** Execution order matters: quote_expiry first so follow-up alerts for just-expired quotes are cleared in the same run. */
export const AGENTS: Agent[] = [
  quoteExpiryAgent,
  pendingDeliveryAgent,
  followupAgent,
  refillDueAgent,
  amcServiceAgent,
  receivablesAgent,
  payablesAgent,
  stalePriceAgent,
  marginGuardAgent,
  lowStockAgent,
  projectBudgetAgent,
  dataHygieneAgent,
  leadFollowupAgent,
  securityCheckAgent,
  stockShortfallAgent,
  controlAgent,
  rateWatchAgent,
  tallyConnectorAgent,
];

export const AGENT_MAP = new Map(AGENTS.map((a) => [a.key, a]));
export const getAgent = (key: string) => AGENT_MAP.get(key);
