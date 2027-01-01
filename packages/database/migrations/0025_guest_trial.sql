CREATE TABLE "workspace_guests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"browser_hash" text NOT NULL,
	"request_key" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "workspace_trial_limits" (
	"bucket" text PRIMARY KEY NOT NULL,
	"issued" integer NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "workspaces" ALTER COLUMN "user_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "workspaces" ADD COLUMN "guest_id" uuid;--> statement-breakpoint
ALTER TABLE "workspaces" ADD COLUMN "last_activity_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "workspaces" ADD COLUMN "trial_expires_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "workspaces" ADD COLUMN "trial_revoked_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "workspaces" ADD COLUMN "trial_reviewed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "workspaces" ADD COLUMN "retention_hours" integer DEFAULT 24 NOT NULL;--> statement-breakpoint
ALTER TABLE "workspaces" ADD COLUMN "analysis_remaining" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "workspaces" ADD COLUMN "analysis_input" jsonb;--> statement-breakpoint
ALTER TABLE "workspaces" ADD COLUMN "analysis_lease_until" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "workspaces" ADD COLUMN "analysis_error" text;--> statement-breakpoint
CREATE UNIQUE INDEX "workspace_guests_request" ON "workspace_guests" USING btree ("browser_hash","request_key");--> statement-breakpoint
CREATE INDEX "workspace_trial_limits_expiry" ON "workspace_trial_limits" USING btree ("expires_at");--> statement-breakpoint
ALTER TABLE "workspaces" ADD CONSTRAINT "workspaces_guest_id_workspace_guests_id_fk" FOREIGN KEY ("guest_id") REFERENCES "public"."workspace_guests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "workspaces_guest" ON "workspaces" USING btree ("guest_id") WHERE "workspaces"."guest_id" is not null;--> statement-breakpoint
CREATE INDEX "workspaces_guest_due" ON "workspaces" USING btree ("trial_expires_at") WHERE "workspaces"."guest_id" is not null;--> statement-breakpoint
CREATE INDEX "workspaces_guest_analysis" ON "workspaces" USING btree ("analysis_lease_until") WHERE "workspaces"."guest_id" is not null and "workspaces"."analysis_input" is not null and "workspaces"."analysis_error" is null;--> statement-breakpoint
ALTER TABLE "workspaces" ADD CONSTRAINT "workspaces_owner" CHECK (num_nonnulls("workspaces"."user_id", "workspaces"."guest_id") = 1);--> statement-breakpoint
ALTER TABLE "workspaces" ADD CONSTRAINT "workspaces_trial_restrictions" CHECK ("workspaces"."guest_id" is null or (not "workspaces"."training" and "workspaces"."retention_hours">0 and "workspaces"."analysis_remaining">=0));