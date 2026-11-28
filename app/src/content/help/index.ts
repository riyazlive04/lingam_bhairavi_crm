/** Help registry: all screens, plus route matching. Maintainer: Sirah Digital. */
import type { HelpScreen } from "./types";
import { sellDeliverScreens } from "./screens/sell-deliver";
import { buyMoneyScreens } from "./screens/buy-money";
import { projectsServiceAdminScreens } from "./screens/projects-service-admin";

export const HELP_SCREENS: HelpScreen[] = [...sellDeliverScreens, ...buyMoneyScreens, ...projectsServiceAdminScreens];

/** "/quotations/[id]" matches "/quotations/12"; most specific (most static segments) wins. */
export function helpForPath(pathname: string): HelpScreen | null {
  const parts = pathname.split("?")[0].replace(/\/+$/, "").split("/").filter(Boolean);
  let best: { s: HelpScreen; score: number } | null = null;
  for (const s of HELP_SCREENS) {
    const r = s.route.split("/").filter(Boolean);
    if (r.length !== parts.length) continue;
    let score = 0, ok = true;
    for (let i = 0; i < r.length; i++) {
      if (r[i].startsWith("[")) continue;
      if (r[i] !== parts[i]) { ok = false; break; }
      score++;
    }
    if (ok && (!best || score > best.score)) best = { s, score };
  }
  return best?.s ?? null;
}
