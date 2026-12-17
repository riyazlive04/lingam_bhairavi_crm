ALTER TABLE "amc_contracts" ADD COLUMN "company" varchar(12) DEFAULT 'lbe' NOT NULL;--> statement-breakpoint
ALTER TABLE "deliveries" ADD COLUMN "company" varchar(12) DEFAULT 'lbe' NOT NULL;--> statement-breakpoint
ALTER TABLE "expenses" ADD COLUMN "company" varchar(12) DEFAULT 'lbe' NOT NULL;--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "company" varchar(12) DEFAULT 'lbe' NOT NULL;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "company" varchar(12) DEFAULT 'lbe' NOT NULL;--> statement-breakpoint
ALTER TABLE "purchase_invoices" ADD COLUMN "company" varchar(12) DEFAULT 'lbe' NOT NULL;--> statement-breakpoint
ALTER TABLE "purchase_orders" ADD COLUMN "company" varchar(12) DEFAULT 'lbe' NOT NULL;--> statement-breakpoint
ALTER TABLE "purchase_returns" ADD COLUMN "company" varchar(12) DEFAULT 'lbe' NOT NULL;--> statement-breakpoint
ALTER TABLE "quotations" ADD COLUMN "company" varchar(12) DEFAULT 'lbe' NOT NULL;--> statement-breakpoint
ALTER TABLE "sales_invoices" ADD COLUMN "company" varchar(12) DEFAULT 'lbe' NOT NULL;--> statement-breakpoint
ALTER TABLE "sales_orders" ADD COLUMN "company" varchar(12) DEFAULT 'lbe' NOT NULL;--> statement-breakpoint
ALTER TABLE "sales_returns" ADD COLUMN "company" varchar(12) DEFAULT 'lbe' NOT NULL;--> statement-breakpoint
ALTER TABLE "service_calls" ADD COLUMN "company" varchar(12) DEFAULT 'lbe' NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "companies" jsonb;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "password_changed_at" timestamp with time zone DEFAULT now() NOT NULL;