CREATE TABLE "application_tailoring" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"application_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"match_score" integer NOT NULL,
	"extracted_keywords" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"matched_skills" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"missing_skills" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"recommended_bullet_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"tailored_summary" text,
	"cover_letter_draft" text,
	"analyzed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "application_tailoring_application_id_unique" UNIQUE("application_id")
);
--> statement-breakpoint
ALTER TABLE "application_tailoring" ADD CONSTRAINT "application_tailoring_application_id_job_applications_id_fk" FOREIGN KEY ("application_id") REFERENCES "public"."job_applications"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "application_tailoring" ADD CONSTRAINT "application_tailoring_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "application_tailoring_user_id_idx" ON "application_tailoring" USING btree ("user_id");