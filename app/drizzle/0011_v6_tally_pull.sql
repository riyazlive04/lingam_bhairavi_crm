CREATE TABLE "tally_diffs" (
	"id" serial PRIMARY KEY NOT NULL,
	"entity_type" varchar(30) NOT NULL,
	"entity_id" integer NOT NULL,
	"tally_name" varchar(250),
	"field" varchar(40) NOT NULL,
	"crm_value" text,
	"tally_value" text,
	"status" varchar(12) DEFAULT 'open' NOT NULL,
	"first_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"resolved_by" integer,
	"resolved_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "source" varchar(10) DEFAULT 'crm' NOT NULL;--> statement-breakpoint
ALTER TABLE "purchase_invoices" ADD COLUMN "source" varchar(10) DEFAULT 'crm' NOT NULL;--> statement-breakpoint
ALTER TABLE "purchase_returns" ADD COLUMN "source" varchar(10) DEFAULT 'crm' NOT NULL;--> statement-breakpoint
ALTER TABLE "sales_invoices" ADD COLUMN "source" varchar(10) DEFAULT 'crm' NOT NULL;--> statement-breakpoint
ALTER TABLE "sales_returns" ADD COLUMN "source" varchar(10) DEFAULT 'crm' NOT NULL;--> statement-breakpoint
ALTER TABLE "tally_links" ADD COLUMN "alter_id" varchar(20);--> statement-breakpoint
CREATE INDEX "tally_diffs_entity_idx" ON "tally_diffs" USING btree ("entity_type","entity_id");--> statement-breakpoint
CREATE UNIQUE INDEX "tally_diffs_open_uq" ON "tally_diffs" USING btree ("entity_type","entity_id","field") WHERE "tally_diffs"."status" = 'open';--> statement-breakpoint
CREATE INDEX "tally_links_guid_idx" ON "tally_links" USING btree ("entity_type","tally_guid");