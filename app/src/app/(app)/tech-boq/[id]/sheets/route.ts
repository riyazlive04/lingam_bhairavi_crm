import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { customers, quotations } from "@/db/schema";
import { getSession } from "@/lib/auth";
import { canRead, canReadTechBoq, canSeeSellingValues } from "@/lib/rbac";
import { canSeeQuote } from "@/lib/record-scope";
import { boqSheetsFor, boqWorkbook } from "@/lib/master-boq-server";

export const dynamic = "force-dynamic";

/**
 * GET /tech-boq/:id/sheets: the BOQ as Excel in the client's master layout, one sheet per category plus SUMMARY.
 * Sales / owner (quotation readers who may see selling values) get supply and erection rates and amounts; the site
 * engineer, and anyone asking with ?prices=0, gets the technical copy without a single rate. Cost is never in it.
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getSession();
  if (!user) return new Response("Not signed in", { status: 401 });
  if (!canReadTechBoq(user)) return new Response("Forbidden", { status: 403 });
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) return new Response("Not found", { status: 404 });
  const db = await getDb();
  const [row] = await db.select({ q: quotations, customer: customers.name }).from(quotations)
    .leftJoin(customers, eq(customers.id, quotations.customerId)).where(eq(quotations.id, id));
  if (!row || !canSeeQuote(user, row.q)) return new Response("Not found", { status: 404 });
  const wantPrices = new URL(req.url).searchParams.get("prices") !== "0";
  const prices = wantPrices && user.role !== "engineer" && canRead(user, "quotations") && canSeeSellingValues(user.role);
  const sheets = await boqSheetsFor(db, id);
  const subtitle = [row.customer, row.q.projectName, row.q.siteLocation].filter(Boolean).join(" · ") || null;
  const buf = await boqWorkbook(sheets, { prices, title: `BOQ ${row.q.number}`, subtitle });
  const file = `${row.q.number.replace(/[^A-Za-z0-9-]+/g, "-")}-${prices ? "boq" : "technical-boq"}.xlsx`;
  return new Response(new Uint8Array(buf), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${file}"`,
      "Cache-Control": "no-store",
    },
  });
}
