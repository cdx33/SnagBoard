ALTER TYPE "public"."event_type" ADD VALUE IF NOT EXISTS 'screen_duplicate_marked';--> statement-breakpoint
ALTER TYPE "public"."event_type" ADD VALUE IF NOT EXISTS 'screen_duplicate_cleared';--> statement-breakpoint
ALTER TABLE "issues" ADD COLUMN IF NOT EXISTS "auto_data" jsonb;--> statement-breakpoint
ALTER TABLE "screens" ADD COLUMN IF NOT EXISTS "duplicate_of" text;--> statement-breakpoint
ALTER TABLE "screens" ADD COLUMN IF NOT EXISTS "duplicate_note" text;--> statement-breakpoint
ALTER TABLE "screens" ADD COLUMN IF NOT EXISTS "duplicate_marked_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "screens" ADD COLUMN IF NOT EXISTS "duplicate_marked_by" text;--> statement-breakpoint
ALTER TABLE "screens" ADD COLUMN IF NOT EXISTS "image_hash" text;--> statement-breakpoint
-- B17 (SPEC §6.2 Auto data): Expected specs and feature links attached before B17 were automatic. Every stored
-- Expected is auto; a feature link is auto unless an issue_edited event set it to its current value (a person
-- linked it in the thread). Events can't tell anything else apart → auto. Nothing is deleted or changed otherwise.
UPDATE "issues" i SET "auto_data" =
  (CASE WHEN i."expected_specs" IS NOT NULL THEN '{"expected": true}'::jsonb ELSE '{}'::jsonb END) ||
  (CASE WHEN i."feature_id" IS NOT NULL AND NOT EXISTS (
     SELECT 1 FROM "events" e
     WHERE e."issue_id" = i."id" AND e."type" = 'issue_edited' AND e."data"->'to'->>'featureId' = i."feature_id"
   ) THEN '{"feature": true}'::jsonb ELSE '{}'::jsonb END)
WHERE i."auto_data" IS NULL AND (i."expected_specs" IS NOT NULL OR i."feature_id" IS NOT NULL);--> statement-breakpoint
UPDATE "issues" SET "auto_data" = NULL WHERE "auto_data" = '{}'::jsonb;
