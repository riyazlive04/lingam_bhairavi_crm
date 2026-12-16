import { z } from "zod";
import { PHONE_MESSAGE, isValidPhone } from "@/lib/phone";
import { isValidGstin } from "@/lib/tally/xml";

/** Shared zod pieces for vendor / customer forms. */
export const optStr = (max: number) => z.string().trim().max(max).optional().transform((v) => (v ? v : null));
export const optEmail = z.union([z.literal(""), z.string().trim().email("Invalid email").max(160)]).optional().transform((v) => (v ? v : null));
export const optGstin = z.union([
  z.literal(""),
  // Same rule Tally sync uses (lib/tally/xml.ts), so a GSTIN saved here never blocks the sync later.
  z.string().trim().toUpperCase().refine(isValidGstin, "Enter a valid GSTIN: 15 characters, state code first (e.g. 33ABCDE1234F1Z5)"),
]).optional().transform((v) => (v ? v : null));
export const optPhone = z.union([
  z.literal(""),
  z.string().trim().max(30).refine(isValidPhone, PHONE_MESSAGE),
]).optional().transform((v) => (v ? v : null));

export const partyBase = {
  name: z.string().trim().min(1, "Name is required").max(200),
  contactPerson: optStr(120),
  phone: optPhone,
  email: optEmail,
  gstin: optGstin,
  address: optStr(2000),
  city: optStr(80),
  paymentTermsDays: z.coerce.number().int().min(0).max(365),
  notes: optStr(4000),
};

export const firstErr = (e: z.ZodError) => e.issues[0]?.message ?? "Invalid input";

/** FormData → plain object (single values; repeated keys keep the last). */
export const formObj = (fd: FormData) => Object.fromEntries([...fd.entries()].filter(([k]) => !k.startsWith("$")));
