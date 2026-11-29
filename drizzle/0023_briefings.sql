CREATE TABLE "briefing_credits" (
	"id" serial PRIMARY KEY NOT NULL,
	"subscriber_id" text NOT NULL,
	"delta" integer NOT NULL,
	"reason" text NOT NULL,
	"stripe_session" text,
	"amount_pence" integer,
	"order_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "briefing_orders" (
	"id" text PRIMARY KEY NOT NULL,
	"subscriber_id" text NOT NULL,
	"kind" text NOT NULL,
	"subject" text NOT NULL,
	"question" text,
	"status" text DEFAULT 'queued' NOT NULL,
	"content" jsonb,
	"cost_pence" real,
	"error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone,
	"emailed_at" timestamp with time zone
);
--> statement-breakpoint
CREATE UNIQUE INDEX "briefing_credits_stripe_idx" ON "briefing_credits" USING btree ("stripe_session");--> statement-breakpoint
CREATE UNIQUE INDEX "briefing_credits_order_reason_idx" ON "briefing_credits" USING btree ("order_id","reason");--> statement-breakpoint
CREATE INDEX "briefing_credits_reader_idx" ON "briefing_credits" USING btree ("subscriber_id");--> statement-breakpoint
CREATE INDEX "briefing_orders_reader_idx" ON "briefing_orders" USING btree ("subscriber_id","created_at");--> statement-breakpoint
CREATE INDEX "briefing_orders_status_idx" ON "briefing_orders" USING btree ("status");