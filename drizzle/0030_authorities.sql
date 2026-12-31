-- England's strategic authorities: the same tables as the councils', in a part of the database of their own, so that no
-- query about councils can reach them (pipeline/jobs/authorities.ts). When one of these tables changes for councils, change it
-- here too: tests/authorities-apart.test.ts compares the two.
CREATE SCHEMA "authorities";
--> statement-breakpoint
CREATE TABLE "authorities"."committees" (LIKE "public"."committees" INCLUDING ALL);--> statement-breakpoint
CREATE TABLE "authorities"."meetings" (LIKE "public"."meetings" INCLUDING ALL);--> statement-breakpoint
CREATE TABLE "authorities"."agenda_items" (LIKE "public"."agenda_items" INCLUDING ALL);--> statement-breakpoint
CREATE TABLE "authorities"."documents" (LIKE "public"."documents" INCLUDING ALL);--> statement-breakpoint
CREATE TABLE "authorities"."councillors" (LIKE "public"."councillors" INCLUDING ALL);--> statement-breakpoint
CREATE TABLE "authorities"."attendance" (LIKE "public"."attendance" INCLUDING ALL);--> statement-breakpoint
CREATE TABLE "authorities"."decisions" (LIKE "public"."decisions" INCLUDING ALL);--> statement-breakpoint
CREATE TABLE "authorities"."declarations" (LIKE "public"."declarations" INCLUDING ALL);--> statement-breakpoint
CREATE TABLE "authorities"."summaries" (LIKE "public"."summaries" INCLUDING ALL);--> statement-breakpoint
CREATE TABLE "authorities"."search_items" (LIKE "public"."search_items" INCLUDING ALL);--> statement-breakpoint
CREATE TABLE "authorities"."council_briefs" (LIKE "public"."council_briefs" INCLUDING ALL);--> statement-breakpoint
CREATE TABLE "authorities"."topic_briefs" (LIKE "public"."topic_briefs" INCLUDING ALL);--> statement-breakpoint
CREATE TABLE "authorities"."source_reads" (LIKE "public"."source_reads" INCLUDING ALL);--> statement-breakpoint
CREATE TABLE "authorities"."pipeline_state" (LIKE "public"."pipeline_state" INCLUDING ALL);
