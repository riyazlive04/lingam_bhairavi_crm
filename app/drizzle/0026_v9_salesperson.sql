ALTER TABLE "quotations" ADD COLUMN IF NOT EXISTS "salesperson_id" integer;--> statement-breakpoint
ALTER TABLE "sales_orders" ADD COLUMN IF NOT EXISTS "salesperson_id" integer;--> statement-breakpoint
ALTER TABLE "sales_invoices" ADD COLUMN IF NOT EXISTS "salesperson_id" integer;--> statement-breakpoint
ALTER TABLE "proforma_invoices" ADD COLUMN IF NOT EXISTS "salesperson_id" integer;--> statement-breakpoint
ALTER TABLE "amc_contracts" ADD COLUMN IF NOT EXISTS "salesperson_id" integer;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "quotations_salesperson_idx" ON "quotations" USING btree ("salesperson_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "so_salesperson_idx" ON "sales_orders" USING btree ("salesperson_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "si_salesperson_idx" ON "sales_invoices" USING btree ("salesperson_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "pi_salesperson_idx" ON "proforma_invoices" USING btree ("salesperson_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "amc_salesperson_idx" ON "amc_contracts" USING btree ("salesperson_id");
