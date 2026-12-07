CREATE TABLE "acquisition" (
	"id" serial PRIMARY KEY NOT NULL,
	"stage" text NOT NULL,
	"product" text NOT NULL,
	"ref" text NOT NULL,
	"utm_source" text,
	"utm_medium" text,
	"utm_campaign" text,
	"utm_content" text,
	"referrer_host" text,
	"landing_path" text,
	"first_seen" date,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "acquisition_stage_ref_idx" ON "acquisition" USING btree ("stage","ref");--> statement-breakpoint
CREATE INDEX "acquisition_created_idx" ON "acquisition" USING btree ("created_at");