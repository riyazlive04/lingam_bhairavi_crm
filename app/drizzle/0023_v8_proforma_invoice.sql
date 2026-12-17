CREATE TABLE "proforma_invoices" (
	"id" serial PRIMARY KEY NOT NULL,
	"company" varchar(12) DEFAULT 'lbe' NOT NULL,
	"number" varchar(40) NOT NULL,
	"order_id" integer NOT NULL,
	"customer_id" integer NOT NULL,
	"proforma_date" date NOT NULL,
	"valid_until" date,
	"bill_mode" varchar(10) DEFAULT 'full' NOT NULL,
	"bill_pct" double precision,
	"intra_state" boolean DEFAULT true NOT NULL,
	"order_value" double precision DEFAULT 0 NOT NULL,
	"subtotal" double precision DEFAULT 0 NOT NULL,
	"tax_amount" double precision DEFAULT 0 NOT NULL,
	"total" double precision DEFAULT 0 NOT NULL,
	"notes" text,
	"terms" text,
	"status" varchar(20) DEFAULT 'issued' NOT NULL,
	"cancel_reason" text,
	"cancelled_by" integer,
	"cancelled_at" timestamp with time zone,
	"sales_invoice_id" integer,
	"created_by" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "proforma_invoice_lines" (
	"id" serial PRIMARY KEY NOT NULL,
	"proforma_id" integer NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"order_line_id" integer,
	"item_id" integer,
	"description" text NOT NULL,
	"hsn" varchar(20),
	"qty" double precision NOT NULL,
	"unit" varchar(20),
	"rate" double precision NOT NULL,
	"gst_rate" double precision DEFAULT 18 NOT NULL,
	"amount" double precision NOT NULL
);
--> statement-breakpoint
ALTER TABLE "proforma_invoice_lines" ADD CONSTRAINT "proforma_invoice_lines_proforma_id_proforma_invoices_id_fk" FOREIGN KEY ("proforma_id") REFERENCES "public"."proforma_invoices"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "pi_number_uq" ON "proforma_invoices" USING btree ("number");--> statement-breakpoint
CREATE INDEX "pi_order_idx" ON "proforma_invoices" USING btree ("order_id");--> statement-breakpoint
CREATE INDEX "pi_customer_idx" ON "proforma_invoices" USING btree ("customer_id");--> statement-breakpoint
CREATE INDEX "pil_proforma_idx" ON "proforma_invoice_lines" USING btree ("proforma_id","sort_order");
