/** The help language picked in this browser (cookie set by the English / தமிழ் switch). Server only. Maintainer: Sirah Digital. */
import { cookies } from "next/headers";
import { HELP_LANG_KEY, isHelpLang, type HelpLang } from "@/content/help/i18n";

export async function getHelpLang(): Promise<HelpLang> {
  const v = (await cookies()).get(HELP_LANG_KEY)?.value;
  return isHelpLang(v) ? v : "en";
}
