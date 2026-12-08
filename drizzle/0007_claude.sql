ALTER TYPE "public"."event_type" ADD VALUE 'changes_applied';--> statement-breakpoint
ALTER TABLE "issues" ADD COLUMN "duplicate_of" integer;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "last_claude_export_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "issues_project_duplicate_idx" ON "issues" USING btree ("project_id","duplicate_of");