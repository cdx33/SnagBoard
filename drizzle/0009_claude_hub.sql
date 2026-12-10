CREATE TABLE "claude_hubs" (
	"project_id" text PRIMARY KEY NOT NULL,
	"key" text,
	"enabled" boolean DEFAULT false NOT NULL,
	"key_created_at" timestamp with time zone,
	"last_used_at" timestamp with time zone,
	"setup" jsonb DEFAULT '{"steps":{}}'::jsonb NOT NULL,
	"baseline" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rate_limits" (
	"bucket" text NOT NULL,
	"window_start" timestamp with time zone NOT NULL,
	"count" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "rate_limits_bucket_window_start_pk" PRIMARY KEY("bucket","window_start")
);
--> statement-breakpoint
ALTER TABLE "issues" ADD COLUMN "visual_facts" jsonb;--> statement-breakpoint
ALTER TABLE "claude_hubs" ADD CONSTRAINT "claude_hubs_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "claude_hubs_key_uq" ON "claude_hubs" USING btree ("key");