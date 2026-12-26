ALTER TABLE "items" ADD COLUMN IF NOT EXISTS "boq_category" varchar(20);--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN IF NOT EXISTS "boq_sort" integer;--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN IF NOT EXISTS "supplier_price" double precision;--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN IF NOT EXISTS "customer_price" double precision;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "items_boq_category_idx" ON "items" USING btree ("boq_category","boq_sort");
