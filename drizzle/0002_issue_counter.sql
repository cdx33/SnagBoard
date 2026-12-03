ALTER TABLE "projects" ADD COLUMN "last_issue_number" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
UPDATE "projects" SET "last_issue_number" = COALESCE((SELECT MAX("number") FROM "issues" WHERE "issues"."project_id" = "projects"."id"), 0);
