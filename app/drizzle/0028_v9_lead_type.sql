ALTER TABLE "leads" ADD COLUMN IF NOT EXISTS "lead_type" varchar(12);--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN IF NOT EXISTS "lead_of_id" integer;
