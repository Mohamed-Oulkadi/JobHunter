CREATE TYPE "public"."profile_entry_type" AS ENUM('WORK', 'PROJECT', 'EDUCATION');--> statement-breakpoint
CREATE TYPE "public"."skill_category" AS ENUM('BACKEND', 'FRONTEND', 'DATABASE', 'DEVOPS_CLOUD', 'AI_DATA', 'OTHER');--> statement-breakpoint
CREATE TYPE "public"."skill_proficiency" AS ENUM('CORE', 'FAMILIAR');--> statement-breakpoint
CREATE TABLE "career_profiles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"headline" text,
	"summary" text,
	"target_roles" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"location" text,
	"linkedin_url" text,
	"github_url" text,
	"portfolio_url" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "career_profiles_user_id_unique" UNIQUE("user_id")
);
--> statement-breakpoint
CREATE TABLE "profile_experiences" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"entry_type" "profile_entry_type" DEFAULT 'WORK' NOT NULL,
	"title" text NOT NULL,
	"organization" text,
	"location" text,
	"start_date" date,
	"end_date" date,
	"is_current" boolean DEFAULT false NOT NULL,
	"bullets" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"skills_used" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "profile_skills" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"name" text NOT NULL,
	"category" "skill_category" DEFAULT 'OTHER' NOT NULL,
	"proficiency" "skill_proficiency" DEFAULT 'CORE' NOT NULL
);
--> statement-breakpoint
ALTER TABLE "career_profiles" ADD CONSTRAINT "career_profiles_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "profile_experiences" ADD CONSTRAINT "profile_experiences_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "profile_skills" ADD CONSTRAINT "profile_skills_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "profile_experiences_user_id_idx" ON "profile_experiences" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "profile_experiences_user_sort_idx" ON "profile_experiences" USING btree ("user_id","sort_order");--> statement-breakpoint
CREATE INDEX "profile_skills_user_id_idx" ON "profile_skills" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "profile_skills_user_lower_name_uidx" ON "profile_skills" USING btree ("user_id",lower("name"));