ALTER TABLE "expense_allocations" ALTER COLUMN "project_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "expense_allocations" ADD COLUMN "order_id" integer;--> statement-breakpoint
ALTER TABLE "expense_allocations" ADD COLUMN "amc_contract_id" integer;--> statement-breakpoint
ALTER TABLE "expense_allocations" ADD COLUMN "service_call_id" integer;--> statement-breakpoint
ALTER TABLE "sales_orders" ADD COLUMN "early_invoice_approved_by" integer;--> statement-breakpoint
ALTER TABLE "sales_orders" ADD COLUMN "early_invoice_approved_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "expense_alloc_expense_idx" ON "expense_allocations" USING btree ("expense_id");--> statement-breakpoint
CREATE INDEX "expense_alloc_order_idx" ON "expense_allocations" USING btree ("order_id");--> statement-breakpoint
CREATE INDEX "expense_alloc_amc_idx" ON "expense_allocations" USING btree ("amc_contract_id");--> statement-breakpoint
CREATE INDEX "expense_alloc_call_idx" ON "expense_allocations" USING btree ("service_call_id");