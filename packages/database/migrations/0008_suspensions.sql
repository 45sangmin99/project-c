CREATE TABLE "identity_suspensions" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"reason" text NOT NULL,
	"effective_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "admin_logs" DROP CONSTRAINT "admin_logs_action_check";--> statement-breakpoint
ALTER TABLE "identity_suspensions" ADD CONSTRAINT "identity_suspensions_user_id_identity_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."identity_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "admin_logs" ADD CONSTRAINT "admin_logs_action_check" CHECK ("admin_logs"."action" in ('reviewer-added', 'reviewer-removed', 'organization-created', 'organization-updated', 'problem-approved', 'problem-returned', 'member-suspended', 'member-restored'));