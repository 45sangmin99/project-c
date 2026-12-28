CREATE TABLE "exam_consents" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "exam_consents_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"invite_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"notice_version" text NOT NULL,
	"agreed_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "exam_consents_once_unique" UNIQUE("invite_id","kind","notice_version"),
	CONSTRAINT "exam_consents_kind_check" CHECK ("exam_consents"."kind" in ('records', 'recording', 'photos', 'desk'))
);
--> statement-breakpoint
CREATE TABLE "exam_invites" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"exam_id" uuid NOT NULL,
	"token" text NOT NULL,
	"applicant_name" text NOT NULL,
	"user_id" uuid,
	"claimed_at" timestamp with time zone,
	"state" text DEFAULT 'not-started' NOT NULL,
	"started_at" timestamp with time zone,
	"finished_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "exam_invites_token_unique" UNIQUE("token"),
	CONSTRAINT "exam_invites_claimed_check" CHECK (("exam_invites"."user_id" is null) = ("exam_invites"."claimed_at" is null)),
	CONSTRAINT "exam_invites_state_check" CHECK (("exam_invites"."state" = 'not-started' and "exam_invites"."started_at" is null and "exam_invites"."finished_at" is null) or ("exam_invites"."state" = 'in-progress' and "exam_invites"."started_at" is not null and "exam_invites"."finished_at" is null) or ("exam_invites"."state" = 'completed' and "exam_invites"."started_at" is not null and "exam_invites"."finished_at" is not null))
);
--> statement-breakpoint
CREATE TABLE "exams" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"name" text NOT NULL,
	"problem_id" text NOT NULL,
	"problem_title" text NOT NULL,
	"time_limit_minutes" integer NOT NULL,
	"is_proctored" boolean NOT NULL,
	"starts_on" date NOT NULL,
	"ends_on" date NOT NULL,
	"weights" jsonb NOT NULL,
	"retention_days" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "exams_period_check" CHECK ("exams"."starts_on" <= "exams"."ends_on"),
	CONSTRAINT "exams_time_limit_check" CHECK ("exams"."time_limit_minutes" > 0),
	CONSTRAINT "exams_retention_days_check" CHECK ("exams"."retention_days" > 0)
);
--> statement-breakpoint
CREATE TABLE "memberships" (
	"organization_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "memberships_organization_id_user_id_pk" PRIMARY KEY("organization_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "organizations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"contact" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "proctoring_sessions" ADD COLUMN "user_id" uuid;--> statement-breakpoint
ALTER TABLE "exam_consents" ADD CONSTRAINT "exam_consents_invite_id_exam_invites_id_fk" FOREIGN KEY ("invite_id") REFERENCES "public"."exam_invites"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exam_consents" ADD CONSTRAINT "exam_consents_user_id_identity_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."identity_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exam_invites" ADD CONSTRAINT "exam_invites_exam_id_exams_id_fk" FOREIGN KEY ("exam_id") REFERENCES "public"."exams"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exam_invites" ADD CONSTRAINT "exam_invites_user_id_identity_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."identity_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exams" ADD CONSTRAINT "exams_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_user_id_identity_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."identity_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "exam_consents_user_id_index" ON "exam_consents" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "exam_invites_exam_id_index" ON "exam_invites" USING btree ("exam_id");--> statement-breakpoint
CREATE INDEX "exam_invites_user_id_index" ON "exam_invites" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "exams_organization_id_index" ON "exams" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "memberships_user_id_index" ON "memberships" USING btree ("user_id");--> statement-breakpoint
ALTER TABLE "proctoring_sessions" ADD CONSTRAINT "proctoring_sessions_user_id_identity_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."identity_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "proctoring_sessions_user_id_index" ON "proctoring_sessions" USING btree ("user_id");