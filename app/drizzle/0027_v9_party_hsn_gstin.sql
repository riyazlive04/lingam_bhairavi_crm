ALTER TABLE "sales_invoice_lines" ADD COLUMN IF NOT EXISTS "hsn" varchar(12);--> statement-breakpoint
ALTER TABLE "quotation_lines" ADD COLUMN IF NOT EXISTS "hsn" varchar(12);--> statement-breakpoint
ALTER TABLE "purchase_order_lines" ADD COLUMN IF NOT EXISTS "hsn" varchar(12);--> statement-breakpoint
ALTER TABLE "sales_invoices" ADD COLUMN IF NOT EXISTS "payment_terms" varchar(120);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "gst_lookups" (
	"id" serial PRIMARY KEY NOT NULL,
	"gstin" varchar(15) NOT NULL,
	"user_id" integer,
	"provider" varchar(20) NOT NULL,
	"result" varchar(20) NOT NULL,
	"data" jsonb,
	"at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "gst_lookups_gstin_idx" ON "gst_lookups" USING btree ("gstin","at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "gst_lookups_user_idx" ON "gst_lookups" USING btree ("user_id","at");
