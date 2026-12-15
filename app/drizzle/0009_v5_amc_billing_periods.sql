ALTER TABLE "sales_invoices" ADD COLUMN "amc_contract_id" integer;--> statement-breakpoint
ALTER TABLE "sales_invoices" ADD COLUMN "amc_period_index" integer;--> statement-breakpoint
CREATE UNIQUE INDEX "si_amc_period_uq" ON "sales_invoices" USING btree ("amc_contract_id","amc_period_index") WHERE "sales_invoices"."amc_contract_id" is not null and "sales_invoices"."status" <> 'cancelled';