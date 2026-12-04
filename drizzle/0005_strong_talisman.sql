CREATE TYPE "public"."discovered_job_status" AS ENUM('NEW', 'PROMOTED', 'DISMISSED');--> statement-breakpoint
CREATE TYPE "public"."watcher_run_status" AS ENUM('NEVER_RUN', 'OK', 'ERROR');--> statement-breakpoint
CREATE TYPE "public"."watcher_source_type" AS ENUM('RSS_ATOM', 'JSON_FEED', 'CAREER_PAGE_HTML');--> statement-breakpoint
CREATE TABLE "discovered_jobs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"watcher_id" uuid NOT NULL,
	"external_guid" text NOT NULL,
	"title" text NOT NULL,
	"company_name" text NOT NULL,
	"location" text,
	"work_mode" "work_mode",
	"job_url" text NOT NULL,
	"raw_snippet" text,
	"match_score" integer DEFAULT 0 NOT NULL,
	"matched_skills" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"status" "discovered_job_status" DEFAULT 'NEW' NOT NULL,
	"promoted_application_id" uuid,
	"discovered_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "job_watchers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"name" text NOT NULL,
	"source_type" "watcher_source_type" DEFAULT 'RSS_ATOM' NOT NULL,
	"feed_url" text NOT NULL,
	"include_keywords" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"exclude_keywords" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"poll_interval_minutes" integer DEFAULT 360 NOT NULL,
	"last_polled_at" timestamp with time zone,
	"last_status" "watcher_run_status" DEFAULT 'NEVER_RUN' NOT NULL,
	"last_error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "discovered_jobs" ADD CONSTRAINT "discovered_jobs_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "discovered_jobs" ADD CONSTRAINT "discovered_jobs_watcher_id_job_watchers_id_fk" FOREIGN KEY ("watcher_id") REFERENCES "public"."job_watchers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "discovered_jobs" ADD CONSTRAINT "discovered_jobs_promoted_application_id_job_applications_id_fk" FOREIGN KEY ("promoted_application_id") REFERENCES "public"."job_applications"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "job_watchers" ADD CONSTRAINT "job_watchers_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "discovered_jobs_user_id_idx" ON "discovered_jobs" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "discovered_jobs_watcher_id_idx" ON "discovered_jobs" USING btree ("watcher_id");--> statement-breakpoint
CREATE INDEX "discovered_jobs_status_idx" ON "discovered_jobs" USING btree ("status");--> statement-breakpoint
CREATE INDEX "discovered_jobs_user_status_score_idx" ON "discovered_jobs" USING btree ("user_id","status","match_score","discovered_at");--> statement-breakpoint
CREATE UNIQUE INDEX "discovered_jobs_user_guid_uidx" ON "discovered_jobs" USING btree ("user_id","external_guid");--> statement-breakpoint
CREATE INDEX "job_watchers_user_id_idx" ON "job_watchers" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "job_watchers_is_active_idx" ON "job_watchers" USING btree ("is_active");--> statement-breakpoint
CREATE INDEX "job_watchers_active_polled_idx" ON "job_watchers" USING btree ("is_active","last_polled_at");