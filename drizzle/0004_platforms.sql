CREATE TYPE "public"."platform" AS ENUM('ios', 'android');--> statement-breakpoint
ALTER TYPE "public"."event_type" ADD VALUE 'issues_sent';--> statement-breakpoint
ALTER TABLE "build_shots" ADD COLUMN "platform" "platform" DEFAULT 'ios' NOT NULL;--> statement-breakpoint
ALTER TABLE "issues" ADD COLUMN "platform_state" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "issues" ADD COLUMN "assignee" text;--> statement-breakpoint
ALTER TABLE "issues" ADD COLUMN "last_sent_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "issues" ADD COLUMN "last_sent_to" text;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "platforms" "platform"[] DEFAULT '{ios,android}'::platform[] NOT NULL;--> statement-breakpoint
ALTER TABLE "screens" ADD COLUMN "reviewed_ios_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "screens" ADD COLUMN "reviewed_ios_by" text;--> statement-breakpoint
ALTER TABLE "screens" ADD COLUMN "reviewed_android_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "screens" ADD COLUMN "reviewed_android_by" text;--> statement-breakpoint
CREATE INDEX "build_shots_screen_platform_idx" ON "build_shots" USING btree ("screen_id","platform","created_at");--> statement-breakpoint
-- B09 backfill (hand-written): everything that existed before platforms is iOS.
UPDATE "screens" SET "reviewed_ios_at" = "reviewed_at", "reviewed_ios_by" = "reviewed_by" WHERE "reviewed_at" IS NOT NULL;--> statement-breakpoint
UPDATE "issues" SET "platform_state" = jsonb_build_object('ios', jsonb_build_object(
  'status', "status",
  'resolvedAt', CASE WHEN "resolved_at" IS NULL THEN NULL ELSE to_jsonb(to_char("resolved_at" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')) END,
  'resolvedBy', "resolved_by",
  'lastConfirmedRound', "last_confirmed_round"
)) WHERE "platform_state" = '{}'::jsonb;--> statement-breakpoint
ALTER TABLE "issues" ALTER COLUMN "platform_state" DROP DEFAULT;
