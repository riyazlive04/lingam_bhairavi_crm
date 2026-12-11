CREATE TABLE "price_categories" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" varchar(120) NOT NULL,
	"markup_pct" double precision NOT NULL,
	"floor_markup_pct" double precision NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "quotation_amc_options" (
	"id" serial PRIMARY KEY NOT NULL,
	"quotation_id" integer NOT NULL,
	"term_years" integer NOT NULL,
	"annual_fee" double precision DEFAULT 0 NOT NULL,
	"total" double precision DEFAULT 0 NOT NULL,
	"visits_per_year" integer DEFAULT 4 NOT NULL,
	"reports" boolean DEFAULT true NOT NULL,
	"qr_register" boolean DEFAULT false NOT NULL,
	"staff_demo" boolean DEFAULT false NOT NULL,
	"priority_support" boolean DEFAULT false NOT NULL,
	"selected" boolean DEFAULT false NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "quotation_negotiations" (
	"id" serial PRIMARY KEY NOT NULL,
	"quotation_id" integer NOT NULL,
	"discount_pct" double precision NOT NULL,
	"proposed_price" double precision,
	"reason" text,
	"customer_request" text,
	"payment_terms" text,
	"requested_by" integer,
	"approver_id" integer,
	"approver_tier" varchar(12),
	"status" varchar(12) DEFAULT 'pending' NOT NULL,
	"decision_note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"decided_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "quotation_refill_schedule" (
	"id" serial PRIMARY KEY NOT NULL,
	"quotation_id" integer NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"extinguisher_type" varchar(80) NOT NULL,
	"capacity" varchar(40),
	"qty" double precision DEFAULT 1 NOT NULL,
	"refill_rate" double precision DEFAULT 0 NOT NULL,
	"hpt_rate" double precision DEFAULT 0 NOT NULL,
	"frequency_months" integer DEFAULT 12 NOT NULL,
	"next_due" date,
	"remarks" text
);
--> statement-breakpoint
ALTER TABLE "audit_log" ADD COLUMN "changes" jsonb;--> statement-breakpoint
ALTER TABLE "follow_ups" ADD COLUMN "independent" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "follow_ups" ADD COLUMN "day_offset" integer;--> statement-breakpoint
ALTER TABLE "follow_ups" ADD COLUMN "outcome_verified" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "category_id" integer;--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "floor_markup_pct" double precision;--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "landed_cost" double precision;--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN "lost_verification_status" varchar(12);--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN "lost_verified_by" integer;--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN "lost_verified_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN "lost_verification_note" text;--> statement-breakpoint
ALTER TABLE "purchase_invoices" ADD COLUMN "freight_amount" double precision DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "purchase_invoices" ADD COLUMN "handling_amount" double precision DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "purchase_invoices" ADD COLUMN "non_recoverable_tax_amount" double precision DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "quotation_lines" ADD COLUMN "spec_to_confirm" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "quotation_lines" ADD COLUMN "line_floor" double precision;--> statement-breakpoint
ALTER TABLE "quotation_lines" ADD COLUMN "category_id" integer;--> statement-breakpoint
ALTER TABLE "quotations" ADD COLUMN "fixed_overhead_amount" double precision DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "quotations" ADD COLUMN "target_margin_pct" double precision;--> statement-breakpoint
ALTER TABLE "quotations" ADD COLUMN "issued_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "quotations" ADD COLUMN "verify_token" varchar(64);--> statement-breakpoint
ALTER TABLE "quotations" ADD COLUMN "brand" varchar(60);--> statement-breakpoint
ALTER TABLE "quotations" ADD COLUMN "offer_type" varchar(20) DEFAULT 'standard' NOT NULL;--> statement-breakpoint
ALTER TABLE "quotations" ADD COLUMN "lost_verification_status" varchar(12);--> statement-breakpoint
ALTER TABLE "quotations" ADD COLUMN "lost_verified_by" integer;--> statement-breakpoint
ALTER TABLE "quotations" ADD COLUMN "lost_verified_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "quotations" ADD COLUMN "lost_verification_note" text;--> statement-breakpoint
ALTER TABLE "quotations" ADD COLUMN "tech_boq_status" varchar(12) DEFAULT 'not_required' NOT NULL;--> statement-breakpoint
ALTER TABLE "quotations" ADD COLUMN "tech_boq_approved_by" integer;--> statement-breakpoint
ALTER TABLE "quotations" ADD COLUMN "tech_boq_approved_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "quotations" ADD COLUMN "tech_boq_note" text;--> statement-breakpoint
ALTER TABLE "quotation_amc_options" ADD CONSTRAINT "quotation_amc_options_quotation_id_quotations_id_fk" FOREIGN KEY ("quotation_id") REFERENCES "public"."quotations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quotation_negotiations" ADD CONSTRAINT "quotation_negotiations_quotation_id_quotations_id_fk" FOREIGN KEY ("quotation_id") REFERENCES "public"."quotations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quotation_refill_schedule" ADD CONSTRAINT "quotation_refill_schedule_quotation_id_quotations_id_fk" FOREIGN KEY ("quotation_id") REFERENCES "public"."quotations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "price_categories_name_uq" ON "price_categories" USING btree ("name");--> statement-breakpoint
CREATE INDEX "qamc_q_idx" ON "quotation_amc_options" USING btree ("quotation_id");--> statement-breakpoint
CREATE INDEX "qneg_q_idx" ON "quotation_negotiations" USING btree ("quotation_id","status");--> statement-breakpoint
CREATE INDEX "qrefill_q_idx" ON "quotation_refill_schedule" USING btree ("quotation_id");--> statement-breakpoint
CREATE UNIQUE INDEX "quotations_verify_token_uq" ON "quotations" USING btree ("verify_token");