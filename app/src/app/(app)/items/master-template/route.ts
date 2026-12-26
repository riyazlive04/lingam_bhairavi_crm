import { getDb } from "@/db";
import { getSession } from "@/lib/auth";
import { canWrite } from "@/lib/rbac";
import { masterTemplateWorkbook } from "@/lib/master-boq-server";

export const dynamic = "force-dynamic";

/** GET /items/master-template: the master BOQ template (current master items with supplier and customer prices). */
export async function GET() {
  const user = await getSession();
  if (!user) return new Response("Not signed in", { status: 401 });
  // it carries supplier prices: item master editors only, like the import itself
  if (!canWrite(user, "items")) return new Response("Forbidden", { status: 403 });
  const buf = await masterTemplateWorkbook(await getDb());
  return new Response(new Uint8Array(buf), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="master-boq-template.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
}
