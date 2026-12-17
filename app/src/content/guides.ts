/** Role guides in the chosen help language: Tamil where a translation exists, English otherwise. Maintainer: Sirah Digital. */
import { GUIDES, type Guide } from "./guides.generated";
import { GUIDES_TA } from "./guides.ta.generated";
import type { HelpLang } from "./help/i18n";

export function guidesFor(lang: HelpLang): Guide[] {
  if (lang !== "ta") return GUIDES;
  return GUIDES.map((g) => GUIDES_TA.find((t) => t.slug === g.slug) ?? g);
}

/** True when this guide is shown in Tamil. */
export const isTamilGuide = (g: Guide) => GUIDES_TA.includes(g);
