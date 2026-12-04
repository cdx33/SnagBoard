CREATE TABLE "inbox_packages" (
	"package_id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"file_name" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"screens" integer NOT NULL,
	"size" integer NOT NULL,
	"figma_url" text NOT NULL,
	"url" text NOT NULL,
	"published_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "inbox_packages_created_idx" ON "inbox_packages" USING btree ("created_at");