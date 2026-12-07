CREATE TYPE "public"."issue_type" AS ENUM('colour', 'font', 'spacing', 'missing', 'copy', 'layout', 'behaviour');--> statement-breakpoint
ALTER TABLE "build_shots" ADD COLUMN "overlay" jsonb;--> statement-breakpoint
ALTER TABLE "build_shots" ADD COLUMN "overlay_updated_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "issues" ADD COLUMN "type" "issue_type";--> statement-breakpoint
ALTER TABLE "issues" ADD COLUMN "expected_specs" jsonb;