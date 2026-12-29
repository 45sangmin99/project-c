CREATE TABLE "assessment_plans" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organization_id" uuid NOT NULL,
	"exam_id" uuid,
	"author_id" uuid NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	"definition" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "assessment_plans_exam_id_unique" UNIQUE("exam_id"),
	CONSTRAINT "assessment_published_id" CHECK ("assessment_plans"."exam_id" is null or "assessment_plans"."id" = "assessment_plans"."exam_id")
);
--> statement-breakpoint
CREATE TABLE "assessment_reviews" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"invite_id" uuid NOT NULL,
	"reviewer_id" uuid NOT NULL,
	"previous_results" jsonb NOT NULL,
	"reviewed_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "assessment_runs" (
	"invite_id" uuid PRIMARY KEY NOT NULL,
	"traces" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"results" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"revision" integer DEFAULT 0 NOT NULL,
	"frozen_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "assessment_plans" ADD CONSTRAINT "assessment_plans_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessment_plans" ADD CONSTRAINT "assessment_plans_exam_id_exams_id_fk" FOREIGN KEY ("exam_id") REFERENCES "public"."exams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessment_plans" ADD CONSTRAINT "assessment_plans_author_id_identity_users_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."identity_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessment_reviews" ADD CONSTRAINT "assessment_reviews_invite_id_assessment_runs_invite_id_fk" FOREIGN KEY ("invite_id") REFERENCES "public"."assessment_runs"("invite_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessment_reviews" ADD CONSTRAINT "assessment_reviews_reviewer_id_identity_users_id_fk" FOREIGN KEY ("reviewer_id") REFERENCES "public"."identity_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessment_runs" ADD CONSTRAINT "assessment_runs_invite_id_exam_invites_id_fk" FOREIGN KEY ("invite_id") REFERENCES "public"."exam_invites"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "assessment_plans_org_updated_idx" ON "assessment_plans" USING btree ("organization_id","updated_at");--> statement-breakpoint
CREATE INDEX "assessment_plans_author_idx" ON "assessment_plans" USING btree ("author_id");--> statement-breakpoint
CREATE INDEX "assessment_reviews_invite_idx" ON "assessment_reviews" USING btree ("invite_id","reviewed_at");--> statement-breakpoint
CREATE INDEX "assessment_reviews_reviewer_idx" ON "assessment_reviews" USING btree ("reviewer_id");