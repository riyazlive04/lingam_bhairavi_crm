CREATE TABLE "purchase_order_files" (
	"id" serial PRIMARY KEY NOT NULL,
	"po_id" integer NOT NULL,
	"name" varchar(160) NOT NULL,
	"mime" varchar(40) NOT NULL,
	"size" integer NOT NULL,
	"data" "bytea" NOT NULL,
	"uploaded_by" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "purchase_order_files" ADD CONSTRAINT "purchase_order_files_po_id_purchase_orders_id_fk" FOREIGN KEY ("po_id") REFERENCES "public"."purchase_orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "purchase_order_files_po_idx" ON "purchase_order_files" USING btree ("po_id");