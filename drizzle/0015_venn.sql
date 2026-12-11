ALTER TYPE "public"."event_type" ADD VALUE IF NOT EXISTS 'proposals_linked';--> statement-breakpoint
ALTER TABLE "issues" ADD COLUMN IF NOT EXISTS "proposal_url" text;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN IF NOT EXISTS "venn_store_key" text;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN IF NOT EXISTS "venn_compare_stores" text[] DEFAULT '{}'::text[] NOT NULL;