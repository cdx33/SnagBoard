ALTER TABLE "feature_occurrences" ADD COLUMN IF NOT EXISTS "matched_via" text;--> statement-breakpoint
ALTER TABLE "screens" ADD COLUMN IF NOT EXISTS "design_context" jsonb;
