"use server";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { requireUser } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { COMPANY_COOKIE, COMPANY_KEYS, companyName, pickCompany } from "@/lib/companies";
import { getActiveCompany } from "@/lib/active-company";
import { flashUrl } from "./projects/_lib/forms";

/** Only same-site paths go back; anything else lands on the dashboard. */
function safeBack(v: FormDataEntryValue | null): string {
  const s = typeof v === "string" ? v : "";
  if (!s.startsWith("/") || s.startsWith("//") || /[\\\u0000-\u001f\u007f]/.test(s) || s.length > 500) return "/";
  return s.split("?")[0] || "/";
}

/** v7 two companies: the switch in the top bar. Only companies this person may use; the choice is kept in a cookie. */
export async function switchCompany(form: FormData) {
  const user = await requireUser();
  const allowed = user.companies ?? [...COMPANY_KEYS];
  const before = await getActiveCompany(user);
  const company = pickCompany(form.get("company"), allowed);
  const c = await cookies();
  c.set(COMPANY_COOKIE, company, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 365 });
  if (company !== before) await audit(await getDb(), user.id, "switch_company", "user", user.id, { from: before, to: company });
  revalidatePath("/", "layout");
  redirect(flashUrl(safeBack(form.get("back")), "ok", `Now working in ${companyName(company)}`));
}
