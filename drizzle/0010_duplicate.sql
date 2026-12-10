ALTER TYPE "public"."event_type" ADD VALUE 'project_copied';--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "copied_from" jsonb;