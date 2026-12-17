ALTER TABLE "sales_invoices" ADD COLUMN "bill_format" varchar(20) DEFAULT 'standard' NOT NULL;--> statement-breakpoint
ALTER TABLE "sales_invoices" ADD COLUMN "walk_in_name" varchar(160);--> statement-breakpoint
ALTER TABLE "sales_invoices" ADD COLUMN "walk_in_phone" varchar(30);--> statement-breakpoint
ALTER TABLE "sales_invoice_lines" ADD COLUMN "unit" varchar(20);--> statement-breakpoint
CREATE TABLE "training_reports" (
	"id" serial PRIMARY KEY NOT NULL,
	"company" varchar(12) DEFAULT 'lbe' NOT NULL,
	"number" varchar(40) NOT NULL,
	"customer_id" integer NOT NULL,
	"order_id" integer,
	"customer_po" varchar(120),
	"report_date" date NOT NULL,
	"trainer_name" varchar(160),
	"client_representative" varchar(160),
	"sections" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_by" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "training_attendees" (
	"id" serial PRIMARY KEY NOT NULL,
	"report_id" integer NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"emp_no" varchar(40),
	"name" varchar(160) NOT NULL,
	"department" varchar(120),
	"plant" varchar(120),
	"phone" varchar(60)
);
--> statement-breakpoint
ALTER TABLE "training_attendees" ADD CONSTRAINT "training_attendees_report_id_training_reports_id_fk" FOREIGN KEY ("report_id") REFERENCES "public"."training_reports"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "tr_number_uq" ON "training_reports" USING btree ("number");--> statement-breakpoint
CREATE INDEX "tr_customer_idx" ON "training_reports" USING btree ("customer_id");--> statement-breakpoint
CREATE INDEX "tr_order_idx" ON "training_reports" USING btree ("order_id");--> statement-breakpoint
CREATE INDEX "tra_report_idx" ON "training_attendees" USING btree ("report_id","sort_order");
