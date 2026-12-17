CREATE TABLE "fitting_entries" (
	"id" serial PRIMARY KEY NOT NULL,
	"project_id" integer NOT NULL,
	"order_line_id" integer NOT NULL,
	"qty_to_date" double precision NOT NULL,
	"date" date NOT NULL,
	"remarks" text,
	"user_id" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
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
CREATE TABLE "site_visits" (
	"id" serial PRIMARY KEY NOT NULL,
	"lead_id" integer,
	"customer_id" integer,
	"project_id" integer,
	"engineer_id" integer NOT NULL,
	"visit_date" date NOT NULL,
	"time_slot" varchar(12) DEFAULT 'any' NOT NULL,
	"systems" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"site_name" varchar(200) NOT NULL,
	"address" text,
	"contact_name" varchar(120),
	"phone" varchar(30),
	"map_link" text,
	"notes" text,
	"status" varchar(12) DEFAULT 'scheduled' NOT NULL,
	"outcome" text,
	"survey_id" integer,
	"rescheduled" integer DEFAULT 0 NOT NULL,
	"visited_at" timestamp with time zone,
	"assigned_by" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN "lost_category" varchar(20);--> statement-breakpoint
ALTER TABLE "quotations" ADD COLUMN "lump_sum" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "quotations" ADD COLUMN "lump_sum_sections" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "quotations" ADD COLUMN "lost_category" varchar(20);--> statement-breakpoint
ALTER TABLE "sales_order_lines" ADD COLUMN "fitted_qty" double precision DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "site_surveys" ADD COLUMN "geo_lat" double precision;--> statement-breakpoint
ALTER TABLE "site_surveys" ADD COLUMN "geo_lng" double precision;--> statement-breakpoint
ALTER TABLE "site_surveys" ADD COLUMN "map_link" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "systems" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
CREATE INDEX "fitting_entries_line_idx" ON "fitting_entries" USING btree ("order_line_id");--> statement-breakpoint
CREATE INDEX "fitting_entries_project_idx" ON "fitting_entries" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "quotation_option_lines_quote_idx" ON "quotation_option_lines" USING btree ("quotation_id");--> statement-breakpoint
CREATE INDEX "site_visits_engineer_idx" ON "site_visits" USING btree ("engineer_id","status","visit_date");--> statement-breakpoint
CREATE INDEX "site_visits_lead_idx" ON "site_visits" USING btree ("lead_id");