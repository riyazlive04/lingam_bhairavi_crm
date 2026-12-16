import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { canWrite } from "@/lib/rbac";
import { Flash } from "@/components/ui";
import { FormPage } from "@/components/patterns";
import { CustomerForm } from "../_components/customer-form";
import { createCustomer } from "../actions";
import { getDb } from "@/db";
import { getCustomerDefaults } from "@/lib/document-settings";

export default async function NewCustomerPage({ searchParams }: { searchParams: Promise<{ err?: string }> }) {
  const user = await requireUser("customers");
  if (!canWrite(user.role, "customers")) redirect("/forbidden");
  const sp = await searchParams;
  const { creditLimit } = await getCustomerDefaults(await getDb());
  return (
    <FormPage title="New customer" back={{ href: "/customers", label: "Customers" }} notices={<Flash err={sp.err} />}>
      <CustomerForm action={createCustomer} cancelHref="/customers" defaultCreditLimit={creditLimit} canSetCreditLimit={user.role === "admin"} />
    </FormPage>
  );
}
