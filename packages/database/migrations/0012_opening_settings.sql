ALTER TABLE "applications" DROP CONSTRAINT "applications_stage";--> statement-breakpoint
ALTER TABLE "openings" ADD COLUMN "ideal_candidate" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "openings" ADD COLUMN "owner_id" uuid;--> statement-breakpoint
ALTER TABLE "openings" ADD COLUMN "reviewer_id" uuid;--> statement-breakpoint
ALTER TABLE "openings" ADD COLUMN "stages" text[] DEFAULT ARRAY['서류','AI 평가','면접','합격','불합격']::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "openings" ADD COLUMN "revision" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "openings" ADD COLUMN "plan_id" uuid;--> statement-breakpoint
ALTER TABLE "openings" ADD CONSTRAINT "openings_owner_id_identity_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."identity_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "openings" ADD CONSTRAINT "openings_reviewer_id_identity_users_id_fk" FOREIGN KEY ("reviewer_id") REFERENCES "public"."identity_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "openings" ADD CONSTRAINT "openings_plan_id_assessment_plans_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."assessment_plans"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "openings" ADD CONSTRAINT "openings_plan_id_unique" UNIQUE("plan_id");--> statement-breakpoint
ALTER TABLE "applications" ADD CONSTRAINT "applications_stage_name" CHECK (length(trim("applications"."stage")) between 1 and 32);