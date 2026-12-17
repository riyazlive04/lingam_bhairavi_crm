CREATE TABLE "quotation_option_lines" (
	"id" serial PRIMARY KEY NOT NULL,
	"quotation_id" integer NOT NULL,
	"option_group" varchar(120) NOT NULL,
	"replaces_section" varchar(120),
	"sort_order" integer NOT NULL,
	"boq_ref" varchar(20),
	"item_id" integer,
	"description" text NOT NULL,
	"qty" double precision NOT NULL,
	"uom" varchar(20) DEFAULT 'Nos' NOT NULL,
	"cost_rate" double precision DEFAULT 0 NOT NULL,
	"cost_date" date,
	"cost_vendor_id" integer,
	"cost_source" varchar(10),
	"supply_rate" double precision DEFAULT 0 NOT NULL,
	"erection_rate" double precision DEFAULT 0 NOT NULL,
	"remarks" text,
	"category_id" integer
);
--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN "lost_category" varchar(20);--> statement-breakpoint
ALTER TABLE "quotations" ADD COLUMN "lump_sum" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "quotations" ADD COLUMN "lump_sum_sections" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "quotations" ADD COLUMN "lost_category" varchar(20);--> statement-breakpoint
CREATE INDEX "quotation_option_lines_quote_idx" ON "quotation_option_lines" USING btree ("quotation_id");