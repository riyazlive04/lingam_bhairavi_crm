"use server";
import { publicError } from "@/lib/errors";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { customers } from "@/db/schema";
import { requireWrite } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { firstErr, formObj } from "../vendors/_components/party-schema";
import { PartyError, SimilarPartyError, assertGstin, assertUniqueCustomerName, canSetCreditLimit, createCustomerRecord, customerSchema } from "@/lib/parties";

/** Back to the New customer form with the message (the typed values come back through FormRestore); after a similar name it offers "Create anyway". */
const backToNew = (err: string, similar = false) => "/customers/new?err=" + encodeURIComponent(err) + (similar ? "&similar=1" : "");

export async function createCustomer(fd: FormData) {
  const user = await requireWrite("customers");
  const p = customerSchema.safeParse(formObj(fd));
  if (!p.success) redirect(backToNew(firstErr(p.error)));
  const db = await getDb();
  let target: string;
  try {
    // same rules as the "+ New customer" panels (lib/parties): unique name and GSTIN, GSTIN check, similar names,
    // default credit limit, audit
    const c = await createCustomerRecord(db, user, formObj(fd), { autoReminders: fd.get("autoReminders") === "on", confirmSimilar: fd.get("confirmSimilar") === "1" });
    target = `/customers/${c.id}?ok=` + encodeURIComponent("Customer created");
  } catch (e) {
    target = backToNew(publicError(e, "Could not create customer", [PartyError]), e instanceof SimilarPartyError);
  }
  revalidatePath("/customers");
  redirect(target);
}

export async function updateCustomer(id: number, fd: FormData) {
  const user = await requireWrite("customers");
  const p = customerSchema.safeParse(formObj(fd));
  if (!p.success) redirect(`/customers/${id}/edit?err=` + encodeURIComponent(firstErr(p.error)));
  const db = await getDb();
  let target: string;
  try {
    await assertUniqueCustomerName(db, p.data.name, id);
    const [before] = await db.select({ gstin: customers.gstin }).from(customers).where(eq(customers.id, id));
    if (!before) throw new Error("Customer not found");
    assertGstin(p.data.gstin, before.gstin);
    const { creditLimit, ...rest } = p.data;
    const r = await db.update(customers)
      .set({ ...rest, ...(canSetCreditLimit(user.role) ? { creditLimit } : {}), autoReminders: fd.get("autoReminders") === "on", active: fd.get("active") === "on" })
      .where(eq(customers.id, id)).returning({ id: customers.id });
    if (!r.length) throw new Error("Customer not found");
    await audit(db, user.id, "update", "customer", id, p.data);
    target = `/customers/${id}?ok=` + encodeURIComponent("Customer updated");
  } catch (e) {
    target = `/customers/${id}/edit?err=` + encodeURIComponent(publicError(e, "Could not update customer", [PartyError]));
  }
  revalidatePath("/customers");
  redirect(target);
}
