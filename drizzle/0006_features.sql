CREATE TYPE "public"."feature_kind" AS ENUM('feature', 'module', 'flow', 'integration');--> statement-breakpoint
CREATE TYPE "public"."feature_source" AS ENUM('auto', 'manual');--> statement-breakpoint
CREATE TABLE "feature_catalogue" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"key" text NOT NULL,
	"name" text NOT NULL,
	"kind" "feature_kind" DEFAULT 'feature' NOT NULL,
	"vendor" text,
	"match_rules" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"states_to_check" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"notes" text,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"version" integer DEFAULT 1 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "feature_ignored_names" (
	"name" text PRIMARY KEY NOT NULL,
	"display_name" text NOT NULL,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "feature_occurrences" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"project_id" text NOT NULL,
	"feature_id" text NOT NULL,
	"screen_id" text NOT NULL,
	"box" jsonb,
	"source" "feature_source" NOT NULL,
	"matched_name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "project_features" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"project_id" text NOT NULL,
	"feature_id" text NOT NULL,
	"platform_state" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"notes" text,
	"assignee" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"version" integer DEFAULT 1 NOT NULL
);
--> statement-breakpoint
ALTER TABLE "issues" ADD COLUMN "feature_id" text;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "feature_detection" jsonb;--> statement-breakpoint
ALTER TABLE "feature_occurrences" ADD CONSTRAINT "feature_occurrences_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "feature_occurrences" ADD CONSTRAINT "feature_occurrences_feature_id_feature_catalogue_id_fk" FOREIGN KEY ("feature_id") REFERENCES "public"."feature_catalogue"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "feature_occurrences" ADD CONSTRAINT "feature_occurrences_screen_id_screens_id_fk" FOREIGN KEY ("screen_id") REFERENCES "public"."screens"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_features" ADD CONSTRAINT "project_features_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_features" ADD CONSTRAINT "project_features_feature_id_feature_catalogue_id_fk" FOREIGN KEY ("feature_id") REFERENCES "public"."feature_catalogue"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "feature_catalogue_key_uq" ON "feature_catalogue" USING btree ("key");--> statement-breakpoint
CREATE UNIQUE INDEX "feature_catalogue_name_uq" ON "feature_catalogue" USING btree (lower("name"));--> statement-breakpoint
CREATE INDEX "feature_occurrences_project_idx" ON "feature_occurrences" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "feature_occurrences_screen_idx" ON "feature_occurrences" USING btree ("screen_id");--> statement-breakpoint
CREATE UNIQUE INDEX "project_features_project_feature_uq" ON "project_features" USING btree ("project_id","feature_id");--> statement-breakpoint
ALTER TABLE "issues" ADD CONSTRAINT "issues_feature_id_feature_catalogue_id_fk" FOREIGN KEY ("feature_id") REFERENCES "public"."feature_catalogue"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "issues_feature_idx" ON "issues" USING btree ("feature_id");