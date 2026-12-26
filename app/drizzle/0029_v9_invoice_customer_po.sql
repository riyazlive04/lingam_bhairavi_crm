ALTER TABLE "sales_invoices" ADD COLUMN IF NOT EXISTS "customer_po_number" varchar(80);--> statement-breakpoint
ALTER TABLE "sales_invoices" ADD COLUMN IF NOT EXISTS "customer_po_date" date;
