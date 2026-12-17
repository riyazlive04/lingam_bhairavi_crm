"use server";
import { PASSWORD_EXPIRY_CHOICES, SECURITY_SETTINGS_KEY, parsePasswordExpiryDays } from "@/lib/password-expiry";
import { allowedCompanies, companiesToStore } from "@/lib/companies";
import { companyName, companySettingKey, parseCompany } from "@/lib/companies";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import bcrypt from "bcryptjs";
import { and, count, eq, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb, type DB } from "@/db";
import { settings, users } from "@/db/schema";
import { requireWrite } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { canWrite, normaliseOverrides } from "@/lib/rbac";
import { accessChanges, ticksFromForm } from "@/lib/user-access";
import { ROLES, type Role } from "@/lib/constants";
import { zPassword } from "@/lib/password-rules";
import { isDemoEmail } from "@/lib/session";
import { APPROVAL_MODES, type ApprovalMode } from "@/lib/pricing";
import { UserError, errMsg, flashUrl, isUniqueViolation, zId } from "../projects/_lib/forms";
import { formatBankDetails, readSetting } from "./_lib/settings";
import { cleanSystems } from "@/lib/site-visits";
import { settingsFormFailure, type SettingsFormState } from "./_lib/form-state";
import { parseRecipients } from "@/lib/agents/security-rules";
import { EVENING_EARLIEST, EVENING_LATEST, EVENING_REPORT_KEY, validEveningTime } from "@/lib/evening-report";

const ROLE_KEYS = Object.keys(ROLES) as [Role, ...Role[]];
const t = (max: number) => z.preprocess((v) => (typeof v === "string" ? v.trim() : ""), z.string().max(max));

async function upsertSetting(db: DB, key: string, value: Record<string, unknown>) {
  await db.insert(settings).values({ key, value }).onConflictDoUpdate({ target: settings.key, set: { value } });
}

// ---------------------------------------------------------------- company & pricing
const CompanyInput = z.object({
  name: z.string().trim().min(1, "Company name is required").max(200),
  tagline: t(200),
  address: t(1000),
  gstin: z.preprocess((v) => (typeof v === "string" ? v.trim().toUpperCase() : ""),
    z.string().refine((g) => g === "" || /^[0-9]{2}[A-Z0-9]{13}$/.test(g), "GSTIN must be 15 characters (e.g. 33ABCDE1234F1Z5)")),
  phone: t(60),
  phone2: t(60),
  email: z.preprocess((v) => (typeof v === "string" ? v.trim() : ""), z.union([z.literal(""), z.email("Enter a valid email")])),
  email2: z.preprocess((v) => (typeof v === "string" ? v.trim() : ""), z.union([z.literal(""), z.email("Enter a valid second email")])),
  website: t(200),
  bankAccountName: t(120),
  bankName: t(120),
  bankAccountNo: t(40),
  bankIfsc: z.preprocess((v) => (typeof v === "string" ? v.trim().toUpperCase() : ""),
    z.string().refine((g) => g === "" || /^[A-Z]{4}0[A-Z0-9]{6}$/.test(g), "IFSC must look like SBIN0001234")),
  bankBranch: t(120),
  upiId: z.preprocess((v) => (typeof v === "string" ? v.trim() : ""),
    z.string().refine((u) => u === "" || /^[\w.-]{2,256}@[A-Za-z0-9]{2,64}$/.test(u), "UPI ID must look like name@bank")),
  declaration: t(1000),
  quoteTerms: t(10000),
  poTerms: t(5000),
  dcTerms: t(5000),
  // v5 customer documents
  brand: t(60),
  centralContact: t(300),
});

/** Used with `useActionState` (`SettingsForm`): a failure returns state so the form keeps what was typed; success redirects. */
export async function saveCompany(prev: SettingsFormState, form: FormData): Promise<SettingsFormState> {
  const user = await requireWrite("settings", "company");
  const db = await getDb();
  let target = "/settings";
  try {
    const d = CompanyInput.parse(Object.fromEntries(form));
    // v7: each company keeps its own profile ("company" for Linga Bhairavi, "chakraa:company" for Chakraa Fire)
    const co = parseCompany(form.get("company"));
    const key = companySettingKey("company", co);
    const existing = await readSetting(db, key);
    const bank = { accountName: d.bankAccountName, bankName: d.bankName, accountNo: d.bankAccountNo, ifsc: d.bankIfsc, branch: d.bankBranch };
    const value = {
      ...existing,
      name: d.name, tagline: d.tagline, address: d.address, gstin: d.gstin, phone: d.phone, phone2: d.phone2, email: d.email, email2: d.email2, website: d.website,
      bank, bankDetails: formatBankDetails(bank), upiId: d.upiId, declaration: d.declaration, quoteTerms: d.quoteTerms, poTerms: d.poTerms, dcTerms: d.dcTerms,
      brand: d.brand, centralContact: d.centralContact,
    };
    await upsertSetting(db, key, value);
    await audit(db, user.id, "update", "settings", null, { key, company: co });
    target = flashUrl(co === "lbe" ? "/settings" : `/settings?company=${co}`, "ok", `Company profile saved for ${companyName(co)}`);
  } catch (e) {
    return settingsFormFailure(prev, e);
  }
  revalidatePath("/", "layout");
  redirect(target);
}

const PricingInput = z.object({
  defaultMarkupPct: z.coerce.number().min(0, "Markup cannot be negative").max(500),
  minMarginPct: z.coerce.number().min(0).max(100),
  gstPct: z.coerce.number().min(0).max(100),
  quoteValidityDays: z.coerce.number().int().min(1).max(365),
  approvalMode: z.enum(APPROVAL_MODES as [ApprovalMode, ...ApprovalMode[]], "Choose when quotations need approval").default("below_margin"),
  noApprovalBelow: z.coerce.number().min(0, "The amount cannot be negative").max(1e10).default(0),
  labourCostPctOfErection: z.coerce.number().min(0, "Labour cost cannot be negative").max(200, "Labour cost must be 200% or less").default(60),
  overheadPct: z.coerce.number().min(0, "Overheads cannot be negative").max(50, "Overheads must be 50% or less").default(3),
});

/** Used with `useActionState` (`SettingsForm`): a failure returns state so the form keeps what was typed; success redirects. */
export async function savePricing(prev: SettingsFormState, form: FormData): Promise<SettingsFormState> {
  const user = await requireWrite("settings", "company");
  const db = await getDb();
  let target = "/settings";
  try {
    const d = PricingInput.parse(Object.fromEntries(form));
    const existing = await readSetting(db, "pricing");
    await upsertSetting(db, "pricing", { ...existing, ...d });
    await audit(db, user.id, "update", "settings", null, { key: "pricing", before: existing, after: d });
    target = flashUrl("/settings#pricing", "ok", "Pricing defaults saved");
  } catch (e) {
    return settingsFormFailure(prev, e);
  }
  revalidatePath("/", "layout");
  redirect(target);
}

// ---------------------------------------------------------------- evening report email
const EveningInput = z.object({
  enabled: z.boolean(),
  recipients: z.preprocess((v) => (typeof v === "string" ? v : ""), z.string().max(2000)).transform((raw, ctx) => {
    const { valid, invalid } = parseRecipients(raw);
    if (invalid.length) ctx.addIssue({ code: "custom", message: `Not an email address: ${invalid.slice(0, 3).join(", ")}` });
    const local = valid.filter((e) => e.toLowerCase().endsWith(".local"));
    if (local.length) ctx.addIssue({ code: "custom", message: `This address can't receive email: ${local[0]}` });
    return valid.join(", ");
  }),
  time: z.preprocess((v) => (typeof v === "string" ? v.trim().slice(0, 5) : ""),
    z.string().refine(validEveningTime, `Pick a time between ${EVENING_EARLIEST} and ${EVENING_LATEST}`)),
});

/** Evening report email settings (settings key "reports.evening"). Same form pattern as company and pricing. */
export async function saveEveningReport(prev: SettingsFormState, form: FormData): Promise<SettingsFormState> {
  const user = await requireWrite("settings", "company");
  const db = await getDb();
  let target = "/settings";
  try {
    const d = EveningInput.parse({ enabled: form.get("enabled") === "on", recipients: form.get("recipients"), time: form.get("time") });
    await upsertSetting(db, EVENING_REPORT_KEY, d);
    await audit(db, user.id, "update", "settings", null, { key: EVENING_REPORT_KEY, enabled: d.enabled, time: d.time, recipients: d.recipients || "all admins" });
    target = `${flashUrl("/settings", "ok", d.enabled ? `The day's report will be emailed every evening after ${d.time}` : "Evening report email switched off")}#evening-report`;
  } catch (e) {
    return settingsFormFailure(prev, e);
  }
  revalidatePath("/settings");
  redirect(target);
}

/** Sends today's report now to the chosen people (a test, or a day the owner wants it early). */
export async function sendEveningReportNow() {
  const user = await requireWrite("settings", "company");
  const db = await getDb();
  let target: string;
  try {
    const { runEveningReport } = await import("@/lib/evening-report-server");
    const r = await runEveningReport(db, { force: true });
    await audit(db, user.id, "email", "settings", null, { key: EVENING_REPORT_KEY, manual: true, sent: r.sent });
    target = r.sent
      ? `${flashUrl("/settings", "ok", `Today's report sent to ${r.recipients} ${r.recipients === 1 ? "person" : "people"}${r.failed ? `, ${r.failed} could not be delivered (see Emails)` : ""}`)}#evening-report`
      : `${flashUrl("/settings", "err", r.note)}#evening-report`;
  } catch (e) {
    target = `${flashUrl("/settings", "err", errMsg(e))}#evening-report`;
  }
  redirect(target);
}

// ---------------------------------------------------------------- users

const NewUser = z.object({
  name: z.string().trim().min(2, "Name is required").max(120),
  email: z.preprocess((v) => (typeof v === "string" ? v.trim().toLowerCase() : v), z.email("Enter a valid email").max(160)),
  role: z.enum(ROLE_KEYS),
  phone: z.preprocess((v) => (typeof v === "string" && v.trim() ? v.trim() : undefined), z.string().max(20).optional()),
  password: zPassword,
});

async function activeAdminCount(db: DB, excludeId?: number) {
  const [r] = await db.select({ n: count() }).from(users)
    .where(and(eq(users.role, "admin"), eq(users.active, true), excludeId ? ne(users.id, excludeId) : undefined));
  return Number(r?.n ?? 0);
}

export async function createUser(form: FormData) {
  const user = await requireWrite("settings");
  const db = await getDb();
  let target = "/settings/users";
  try {
    const d = NewUser.parse(Object.fromEntries(form));
    const [dupe] = await db.select({ id: users.id }).from(users).where(sql`lower(${users.email}) = ${d.email}`).limit(1);
    if (dupe) throw new UserError("A user with this email already exists");
    const passwordHash = await bcrypt.hash(d.password, 10);
    // v8: the Add user form carries the access editor; only ticks that differ from the role defaults are kept
    const access = canWrite(user, "users") && [...form.keys()].some((k) => k.startsWith("r:")) ? normaliseOverrides(d.role, ticksFromForm(form)) : null;
    let row: { id: number };
    try {
      [row] = await db.insert(users).values({
        name: d.name, email: d.email, role: d.role, phone: d.phone ?? null, passwordHash, active: true, passwordChangedAt: new Date(), access,
        // v6: they set their own password at first sign in (demo logins keep the shared one)
        mustChangePassword: !isDemoEmail(d.email),
      }).returning({ id: users.id });
    } catch (e) {
      if (isUniqueViolation(e)) throw new UserError("A user with this email already exists");
      throw e;
    }
    await audit(db, user.id, "create", "user", row.id, { email: d.email, role: d.role, ...(access ? { access } : {}) });
    if (access) await audit(db, user.id, "access_change", "user", row.id, { mode: "create", overrides: access }, accessChanges(d.role, null, d.role, access));
    target = flashUrl("/settings/users", "ok", `User ${d.name} added. Share the temporary password securely`);
  } catch (e) {
    target = flashUrl("/settings/users", "err", errMsg(e));
  }
  revalidatePath("/settings/users");
  redirect(target);
}

export async function changeUserRole(form: FormData) {
  const user = await requireWrite("settings");
  const db = await getDb();
  let target = "/settings/users";
  try {
    const id = zId.parse(form.get("id"));
    const role = z.enum(ROLE_KEYS).parse(form.get("role"));
    if (id === user.id) throw new UserError("You cannot change your own role");
    const [u] = await db.select().from(users).where(eq(users.id, id)).limit(1);
    if (!u) throw new UserError("User not found");
    if (u.role !== role) {
      if (u.role === "admin" && u.active && (await activeAdminCount(db, id)) === 0) throw new UserError("At least one active admin is required");
      // v6: access ticks were relative to the old role, so the new role starts from its own defaults
      await db.update(users).set({ role, access: null, sessionVersion: sql`${users.sessionVersion} + 1` }).where(eq(users.id, id));
      await audit(db, user.id, "update", "user", id, { role: [u.role, role], ...(u.access ? { accessReset: true } : {}) });
    }
    target = flashUrl("/settings/users", "ok", `${u.name} is now ${ROLES[role]}. They sign in again to pick it up`);
  } catch (e) {
    target = flashUrl("/settings/users", "err", errMsg(e));
  }
  revalidatePath("/settings/users");
  redirect(target);
}

/** v6 site visits: the systems a site engineer handles, so the visit form suggests the right person. */
export async function setUserSystems(form: FormData) {
  const user = await requireWrite("settings");
  const db = await getDb();
  let target = "/settings/users";
  try {
    const id = zId.parse(form.get("id"));
    const [u] = await db.select({ id: users.id, name: users.name, systems: users.systems }).from(users).where(eq(users.id, id)).limit(1);
    if (!u) throw new UserError("User not found");
    const systems = cleanSystems(form.getAll("systems"));
    await db.update(users).set({ systems }).where(eq(users.id, id));
    await audit(db, user.id, "update", "user", id, null, { systems: [u.systems ?? [], systems] });
    target = flashUrl("/settings/users", "ok", `Systems saved for ${u.name}`);
  } catch (e) {
    target = flashUrl("/settings/users", "err", errMsg(e));
  }
  revalidatePath("/settings/users");
  redirect(target);
}

export async function setUserActive(form: FormData) {
  const user = await requireWrite("settings");
  const db = await getDb();
  let target = "/settings/users";
  try {
    const id = zId.parse(form.get("id"));
    const active = form.get("active") === "1";
    if (id === user.id && !active) throw new UserError("You cannot deactivate yourself");
    const [u] = await db.select().from(users).where(eq(users.id, id)).limit(1);
    if (!u) throw new UserError("User not found");
    if (!active && u.role === "admin" && (await activeAdminCount(db, id)) === 0) throw new UserError("At least one active admin is required");
    await db.update(users).set({ active }).where(eq(users.id, id));
    await audit(db, user.id, "update", "user", id, { active });
    target = flashUrl("/settings/users", "ok", `${u.name} ${active ? "activated" : "deactivated. They can no longer sign in"}`);
  } catch (e) {
    target = flashUrl("/settings/users", "err", errMsg(e));
  }
  revalidatePath("/settings/users");
  redirect(target);
}

/** v7 two companies: which companies a person may work in (both by default; the owner always has both). */
export async function setUserCompanies(form: FormData) {
  const user = await requireWrite("settings");
  const db = await getDb();
  let target = "/settings/users";
  try {
    const id = zId.parse(form.get("id"));
    const [u] = await db.select({ id: users.id, name: users.name, role: users.role, companies: users.companies }).from(users).where(eq(users.id, id)).limit(1);
    if (!u) throw new UserError("User not found");
    const picked = form.getAll("companies");
    if (!picked.length) throw new UserError("Tick at least one company");
    const companies = u.role === "admin" ? null : companiesToStore(picked);
    await db.update(users).set({ companies }).where(eq(users.id, id));
    await audit(db, user.id, "update", "user", id, null, { companies: [u.companies ?? null, companies] });
    target = flashUrl("/settings/users", "ok", `${u.name} can now use ${allowedCompanies(companies, u.role).map(companyName).join(" and ")}`);
  } catch (e) {
    target = flashUrl("/settings/users", "err", errMsg(e));
  }
  revalidatePath("/settings/users");
  redirect(target);
}

/** v7 optional password expiry: Off (default), 30, 60 or 90 days. Demo logins are never asked. */
export async function savePasswordExpiry(form: FormData) {
  const user = await requireWrite("settings");
  const db = await getDb();
  let target = "/settings/users#security";
  try {
    const days = z.coerce.number().refine((n) => (PASSWORD_EXPIRY_CHOICES as readonly number[]).includes(n), "Choose Off, 30, 60 or 90 days").parse(form.get("passwordExpiryDays"));
    const existing = await readSetting(db, SECURITY_SETTINGS_KEY);
    const before = parsePasswordExpiryDays(existing);
    await upsertSetting(db, SECURITY_SETTINGS_KEY, { ...existing, passwordExpiryDays: days });
    await audit(db, user.id, "update", "settings", null, { key: SECURITY_SETTINGS_KEY }, { passwordExpiryDays: [before, days] });
    target = flashUrl("/settings/users#security", "ok", days ? `Passwords now expire after ${days} days` : "Password expiry is off");
  } catch (e) {
    target = flashUrl("/settings/users#security", "err", errMsg(e));
  }
  revalidatePath("/", "layout");
  redirect(target);
}

export async function resetPassword(form: FormData) {
  const user = await requireWrite("settings");
  const db = await getDb();
  let target = "/settings/users";
  try {
    const id = zId.parse(form.get("id"));
    const password = zPassword.parse(form.get("password"));
    const [u] = await db.select({ id: users.id, name: users.name, email: users.email }).from(users).where(eq(users.id, id)).limit(1);
    if (!u) throw new UserError("User not found");
    // v6: after a reset they must pick their own password at next sign in (not for demo logins or your own account)
    const force = id !== user.id && !isDemoEmail(u.email);
    await db.update(users).set({
      passwordHash: await bcrypt.hash(password, 10), passwordChangedAt: new Date(), sessionVersion: sql`${users.sessionVersion} + 1`, mustChangePassword: force,
    }).where(eq(users.id, id));
    await audit(db, user.id, "update", "user", id, { passwordReset: true, mustChangePassword: force });
    target = flashUrl("/settings/users", "ok", force ? `Password reset for ${u.name}. They will set their own at next sign in` : `Password reset for ${u.name}`);
  } catch (e) {
    target = flashUrl("/settings/users", "err", errMsg(e));
  }
  revalidatePath("/settings/users");
  redirect(target);
}
