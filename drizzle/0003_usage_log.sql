CREATE TABLE "usage_log" (
	"id" serial PRIMARY KEY NOT NULL,
	"kind" text NOT NULL,
	"visitor" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "usage_log_kind_time_idx" ON "usage_log" USING btree ("kind","created_at");