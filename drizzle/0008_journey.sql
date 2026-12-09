ALTER TYPE "public"."event_type" ADD VALUE 'journey_marked';--> statement-breakpoint
ALTER TABLE "issues" ADD COLUMN "severity_confirmed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "issues" ADD COLUMN "severity_confirmed_by" text;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "journey" jsonb;--> statement-breakpoint
-- B13 backfill: issues a person created have a confirmed severity; Claude's (source = claude) wait for a person.
UPDATE "issues" SET "severity_confirmed_at" = "created_at", "severity_confirmed_by" = "author_name" WHERE "source" = 'human';
