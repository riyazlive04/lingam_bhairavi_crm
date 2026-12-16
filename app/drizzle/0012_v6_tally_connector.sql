CREATE TABLE "tally_agent_jobs" (
	"id" serial PRIMARY KEY NOT NULL,
	"status" varchar(12) DEFAULT 'pending' NOT NULL,
	"request" text NOT NULL,
	"response" text,
	"error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"taken_at" timestamp with time zone,
	"done_at" timestamp with time zone
);
--> statement-breakpoint
CREATE INDEX "tally_agent_jobs_status_idx" ON "tally_agent_jobs" USING btree ("status","id");