CREATE TABLE IF NOT EXISTS "vendor_categories" (
	"id" serial PRIMARY KEY NOT NULL,
	"vendor_id" integer NOT NULL REFERENCES "vendors"("id") ON DELETE cascade,
	"kind" varchar(20) NOT NULL,
	"value" varchar(120) NOT NULL,
	"note" text,
	"created_by" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "vendor_categories_uq" ON "vendor_categories" USING btree ("vendor_id","kind",lower("value"));--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "vendor_categories_kind_idx" ON "vendor_categories" USING btree ("kind",lower("value"));
