CREATE TABLE "admin_logs" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "admin_logs_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"admin_id" uuid NOT NULL,
	"action" text NOT NULL,
	"target_id" uuid NOT NULL,
	"user_id" uuid,
	"detail" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "admin_logs_action_check" CHECK ("admin_logs"."action" in ('reviewer-added', 'reviewer-removed', 'organization-created', 'organization-updated', 'problem-approved', 'problem-returned')),
	CONSTRAINT "admin_logs_user_id_check" CHECK (("admin_logs"."action" in ('reviewer-added', 'reviewer-removed')) = ("admin_logs"."user_id" is not null))
);
--> statement-breakpoint
CREATE TABLE "authored_problems" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"author_id" uuid NOT NULL,
	"state" text DEFAULT 'draft' NOT NULL,
	"content" jsonb NOT NULL,
	"notes" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"requested_at" timestamp with time zone,
	"decided_at" timestamp with time zone,
	"saved_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "authored_problems_state_check" CHECK (("authored_problems"."state" = 'draft' and "authored_problems"."requested_at" is null and "authored_problems"."decided_at" is null) or ("authored_problems"."state" = 'waiting' and "authored_problems"."requested_at" is not null) or ("authored_problems"."state" in ('returned', 'approved') and "authored_problems"."requested_at" is not null and "authored_problems"."decided_at" is not null)),
	CONSTRAINT "authored_problems_content_check" CHECK (jsonb_typeof("authored_problems"."content") = 'object')
);
--> statement-breakpoint
-- 이미 가입한 회원의 가입일은 알 수 없다. 기본값을 함께 넣으면 모두 지금으로 채워지므로 나눠서 넣는다.
ALTER TABLE "identity_users" ADD COLUMN "created_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "identity_users" ALTER COLUMN "created_at" SET DEFAULT now();--> statement-breakpoint
ALTER TABLE "admin_logs" ADD CONSTRAINT "admin_logs_admin_id_identity_users_id_fk" FOREIGN KEY ("admin_id") REFERENCES "public"."identity_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "authored_problems" ADD CONSTRAINT "authored_problems_author_id_identity_users_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."identity_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "authored_problems_author_id_index" ON "authored_problems" USING btree ("author_id");--> statement-breakpoint
CREATE INDEX "authored_problems_state_requested_at_index" ON "authored_problems" USING btree ("state","requested_at");