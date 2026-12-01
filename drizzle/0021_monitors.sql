CREATE TABLE "monitors" (
	"subscriber_id" text PRIMARY KEY NOT NULL,
	"plan" text NOT NULL,
	"councils" text[] DEFAULT '{}'::text[] NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"stripe_customer_id" text,
	"stripe_subscription_id" text,
	"paid_until" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "monitors_subscription_idx" ON "monitors" USING btree ("stripe_subscription_id");