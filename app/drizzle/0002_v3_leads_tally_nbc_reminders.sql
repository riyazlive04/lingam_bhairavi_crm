CREATE TABLE "lead_activities" (
	"id" serial PRIMARY KEY NOT NULL,
	"lead_id" integer NOT NULL,
	"date" date NOT NULL,
	"mode" varchar(20) NOT NULL,
	"notes" text,
	"next_date" date,
	"user_id" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "leads" (
	"id" serial PRIMARY KEY NOT NULL,
	"number" varchar(40) NOT NULL,
	"name" varchar(200) NOT NULL,
	"company" varchar(200),
	"phone" varchar(30),
	"email" varchar(160),
	"city" varchar(80),
	"source" varchar(20) NOT NULL,
	"branch" varchar(60),
	"interest" varchar(12) DEFAULT 'product' NOT NULL,
	"requirement" text,
	"est_value" double precision DEFAULT 0 NOT NULL,
	"status" varchar(12) DEFAULT 'new' NOT NULL,
	"owner_id" integer,
	"next_follow_up_date" date,
	"customer_id" integer,
	"quotation_id" integer,
	"project_id" integer,
	"site_survey_id" integer,
	"lost_reason" text,
	"created_by" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"closed_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "nbc_rules" (
	"id" serial PRIMARY KEY NOT NULL,
	"edition" varchar(20) DEFAULT 'NBC 2016' NOT NULL,
	"group_code" varchar(2) NOT NULL,
	"subdivision" varchar(20) NOT NULL,
	"occupancy" varchar(160) NOT NULL,
	"condition" varchar(200) NOT NULL,
	"min_height_m" double precision,
	"min_inclusive" boolean DEFAULT false NOT NULL,
	"max_height_m" double precision,
	"max_inclusive" boolean DEFAULT true NOT NULL,
	"min_rooms" integer,
	"max_rooms" integer,
	"min_area_sqm" double precision,
	"max_area_sqm" double precision,
	"requirements" jsonb NOT NULL,
	"source_ref" varchar(120),
	"sort_order" integer DEFAULT 0 NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "quotation_price_checks" (
	"id" serial PRIMARY KEY NOT NULL,
	"quotation_id" integer NOT NULL,
	"user_id" integer,
	"cost_before" double precision NOT NULL,
	"cost_after" double precision NOT NULL,
	"margin_pct_before" double precision NOT NULL,
	"margin_pct_after" double precision NOT NULL,
	"details" jsonb NOT NULL,
	"applied" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "refill_reminders" (
	"id" serial PRIMARY KEY NOT NULL,
	"customer_id" integer NOT NULL,
	"kind" varchar(8) NOT NULL,
	"due_date" date NOT NULL,
	"stage" integer NOT NULL,
	"units" integer DEFAULT 0 NOT NULL,
	"email_outbox_id" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "security_checks" (
	"id" serial PRIMARY KEY NOT NULL,
	"ran_at" timestamp with time zone DEFAULT now() NOT NULL,
	"status" varchar(10) NOT NULL,
	"findings" jsonb NOT NULL,
	"emailed" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE "site_surveys" (
	"id" serial PRIMARY KEY NOT NULL,
	"number" varchar(40) NOT NULL,
	"customer_id" integer,
	"lead_id" integer,
	"quotation_id" integer,
	"project_name" varchar(200) NOT NULL,
	"site_address" text,
	"group_code" varchar(2),
	"subdivision" varchar(20),
	"height_m" double precision,
	"floors_above" integer,
	"basements" integer DEFAULT 0 NOT NULL,
	"plot_area_sqm" double precision,
	"built_up_area_sqm" double precision,
	"rooms" integer,
	"setbacks" jsonb,
	"supply" varchar(4),
	"answers" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"result" jsonb,
	"matched_rule_id" integer,
	"status" varchar(12) DEFAULT 'draft' NOT NULL,
	"review_note" text,
	"approved_by" integer,
	"approved_at" timestamp with time zone,
	"created_by" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tally_links" (
	"id" serial PRIMARY KEY NOT NULL,
	"entity_type" varchar(30) NOT NULL,
	"entity_id" integer NOT NULL,
	"tally_name" varchar(250),
	"tally_guid" varchar(120),
	"tally_voucher_no" varchar(60),
	"hash" varchar(64),
	"last_synced_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tally_sync_runs" (
	"id" serial PRIMARY KEY NOT NULL,
	"trigger" varchar(10) NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone,
	"status" varchar(10) DEFAULT 'ok' NOT NULL,
	"counts" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"errors" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"summary" text
);
--> statement-breakpoint
CREATE INDEX "lead_act_idx" ON "lead_activities" USING btree ("lead_id");--> statement-breakpoint
CREATE UNIQUE INDEX "leads_number_uq" ON "leads" USING btree ("number");--> statement-breakpoint
CREATE INDEX "leads_status_idx" ON "leads" USING btree ("status","next_follow_up_date");--> statement-breakpoint
CREATE INDEX "nbc_group_idx" ON "nbc_rules" USING btree ("group_code","sort_order");--> statement-breakpoint
CREATE INDEX "qpc_q_idx" ON "quotation_price_checks" USING btree ("quotation_id");--> statement-breakpoint
CREATE UNIQUE INDEX "refill_rem_uq" ON "refill_reminders" USING btree ("customer_id","kind","due_date","stage");--> statement-breakpoint
CREATE UNIQUE INDEX "site_surveys_number_uq" ON "site_surveys" USING btree ("number");--> statement-breakpoint
CREATE UNIQUE INDEX "tally_links_uq" ON "tally_links" USING btree ("entity_type","entity_id");