CREATE TABLE "amc_extinguisher_checks" (
	"id" serial PRIMARY KEY NOT NULL,
	"visit_id" integer NOT NULL,
	"asset_id" integer NOT NULL,
	"result" varchar(20) DEFAULT 'ok' NOT NULL,
	"remarks" varchar(300),
	"checked_by" integer,
	"checked_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "extinguisher_assets" ADD COLUMN "contract_id" integer;--> statement-breakpoint
ALTER TABLE "extinguisher_assets" ADD COLUMN "site" varchar(120);--> statement-breakpoint
ALTER TABLE "extinguisher_assets" ADD COLUMN "capacity" varchar(40);--> statement-breakpoint
ALTER TABLE "extinguisher_assets" ADD COLUMN "sort_order" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "amc_ext_check_uq" ON "amc_extinguisher_checks" USING btree ("visit_id","asset_id");--> statement-breakpoint
CREATE INDEX "ext_contract_idx" ON "extinguisher_assets" USING btree ("contract_id","site");