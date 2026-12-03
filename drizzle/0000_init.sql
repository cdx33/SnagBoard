CREATE TYPE "public"."event_type" AS ENUM('issue_created', 'issue_edited', 'issue_moved', 'status_changed', 'issue_deleted', 'issue_restored', 'reply_added', 'screen_reviewed', 'screen_unreviewed', 'build_shot_added', 'round_started', 'first_pass_completed', 'suggestions_imported', 'jira_keys_set');--> statement-breakpoint
CREATE TYPE "public"."issue_shape" AS ENUM('pin', 'box');--> statement-breakpoint
CREATE TYPE "public"."issue_source" AS ENUM('human', 'claude');--> statement-breakpoint
CREATE TYPE "public"."issue_status" AS ENUM('suggested', 'open', 'resolved', 'wont_fix');--> statement-breakpoint
CREATE TYPE "public"."issue_target" AS ENUM('design', 'build');--> statement-breakpoint
CREATE TYPE "public"."project_status" AS ENUM('importing', 'ready', 'archived');--> statement-breakpoint
CREATE TYPE "public"."severity" AS ENUM('P1', 'P2', 'P3');--> statement-breakpoint
CREATE TYPE "public"."variant_kind" AS ENUM('phone', 'full');--> statement-breakpoint
CREATE TABLE "auth_attempts" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"ip" text NOT NULL,
	"ok" boolean NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "build_shots" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"screen_id" text NOT NULL,
	"round" integer NOT NULL,
	"url" text NOT NULL,
	"width" integer NOT NULL,
	"height" integer NOT NULL,
	"uploaded_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "categories" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"project_id" text NOT NULL,
	"key" text NOT NULL,
	"name" text NOT NULL,
	"position" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "events" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"project_id" text NOT NULL,
	"issue_id" text,
	"screen_id" text,
	"type" "event_type" NOT NULL,
	"by" text,
	"data" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "issues" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"project_id" text NOT NULL,
	"screen_id" text NOT NULL,
	"number" integer NOT NULL,
	"target" "issue_target" NOT NULL,
	"build_shot_id" text,
	"shape" "issue_shape" NOT NULL,
	"x" double precision NOT NULL,
	"y" double precision NOT NULL,
	"w" double precision,
	"h" double precision,
	"element_name" text NOT NULL,
	"body" text NOT NULL,
	"severity" "severity" DEFAULT 'P2' NOT NULL,
	"status" "issue_status" NOT NULL,
	"source" "issue_source" DEFAULT 'human' NOT NULL,
	"round_created" integer NOT NULL,
	"last_confirmed_round" integer,
	"jira_key" text,
	"author_name" text NOT NULL,
	"resolved_at" timestamp with time zone,
	"resolved_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "projects" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"slug" text NOT NULL,
	"name" text NOT NULL,
	"figma_file_key" text NOT NULL,
	"figma_file_name" text NOT NULL,
	"figma_root_node_id" text NOT NULL,
	"figma_url" text NOT NULL,
	"package_version" integer NOT NULL,
	"package_id" text NOT NULL,
	"device" jsonb NOT NULL,
	"status" "project_status" DEFAULT 'importing' NOT NULL,
	"current_round" integer DEFAULT 1 NOT NULL,
	"first_pass_completed_at" timestamp with time zone,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "replies" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"issue_id" text NOT NULL,
	"author_name" text NOT NULL,
	"body" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "screens" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"project_id" text NOT NULL,
	"category_id" text NOT NULL,
	"key" text NOT NULL,
	"figma_node_id" text NOT NULL,
	"figma_name" text NOT NULL,
	"display_name" text NOT NULL,
	"state_label" text,
	"position" integer NOT NULL,
	"frame_w" double precision NOT NULL,
	"frame_h" double precision NOT NULL,
	"image_url" text NOT NULL,
	"image_w" integer NOT NULL,
	"image_h" integer NOT NULL,
	"image_scale" double precision NOT NULL,
	"thumb_url" text NOT NULL,
	"thumb_w" integer NOT NULL,
	"thumb_h" integer NOT NULL,
	"annotations_url" text,
	"variant_group_key" text,
	"variant_kind" "variant_kind",
	"reviewed_at" timestamp with time zone,
	"reviewed_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "build_shots" ADD CONSTRAINT "build_shots_screen_id_screens_id_fk" FOREIGN KEY ("screen_id") REFERENCES "public"."screens"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "categories" ADD CONSTRAINT "categories_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_issue_id_issues_id_fk" FOREIGN KEY ("issue_id") REFERENCES "public"."issues"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_screen_id_screens_id_fk" FOREIGN KEY ("screen_id") REFERENCES "public"."screens"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "issues" ADD CONSTRAINT "issues_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "issues" ADD CONSTRAINT "issues_screen_id_screens_id_fk" FOREIGN KEY ("screen_id") REFERENCES "public"."screens"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "issues" ADD CONSTRAINT "issues_build_shot_id_build_shots_id_fk" FOREIGN KEY ("build_shot_id") REFERENCES "public"."build_shots"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "replies" ADD CONSTRAINT "replies_issue_id_issues_id_fk" FOREIGN KEY ("issue_id") REFERENCES "public"."issues"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "screens" ADD CONSTRAINT "screens_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "screens" ADD CONSTRAINT "screens_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "auth_attempts_ip_created_idx" ON "auth_attempts" USING btree ("ip","created_at");--> statement-breakpoint
CREATE INDEX "build_shots_screen_idx" ON "build_shots" USING btree ("screen_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "categories_project_key_uq" ON "categories" USING btree ("project_id","key");--> statement-breakpoint
CREATE INDEX "events_project_created_idx" ON "events" USING btree ("project_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "issues_project_number_uq" ON "issues" USING btree ("project_id","number");--> statement-breakpoint
CREATE INDEX "issues_project_status_idx" ON "issues" USING btree ("project_id","status");--> statement-breakpoint
CREATE INDEX "issues_screen_idx" ON "issues" USING btree ("screen_id");--> statement-breakpoint
CREATE UNIQUE INDEX "projects_slug_uq" ON "projects" USING btree ("slug");--> statement-breakpoint
CREATE INDEX "replies_issue_idx" ON "replies" USING btree ("issue_id");--> statement-breakpoint
CREATE UNIQUE INDEX "screens_project_key_uq" ON "screens" USING btree ("project_id","key");--> statement-breakpoint
CREATE INDEX "screens_project_position_idx" ON "screens" USING btree ("project_id","position");