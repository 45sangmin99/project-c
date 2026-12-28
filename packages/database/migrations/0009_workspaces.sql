CREATE TABLE "workspace_batches" (
	"attempt_id" uuid NOT NULL,
	"batch_number" integer NOT NULL,
	"digest" text NOT NULL,
	"object_key" text NOT NULL,
	"first_sequence" integer NOT NULL,
	"last_sequence" integer NOT NULL,
	"accepted_through" integer NOT NULL,
	"missing" jsonb NOT NULL,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "workspace_batches_attempt_id_batch_number_pk" PRIMARY KEY("attempt_id","batch_number"),
	CONSTRAINT "workspace_event_range" CHECK ("workspace_batches"."first_sequence">0 and "workspace_batches"."last_sequence">="workspace_batches"."first_sequence" and "workspace_batches"."batch_number">0)
);
--> statement-breakpoint
CREATE TABLE "workspace_consents" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"version" text NOT NULL,
	"training" boolean NOT NULL,
	"accepted_at" timestamp with time zone DEFAULT now() NOT NULL,
	"revoked_at" timestamp with time zone,
	"erase_pending" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE "workspace_requests" (
	"user_id" uuid NOT NULL,
	"key" text NOT NULL,
	"digest" text NOT NULL,
	"attempt_id" uuid NOT NULL,
	"result" jsonb NOT NULL,
	CONSTRAINT "workspace_requests_user_id_key_pk" PRIMARY KEY("user_id","key")
);
--> statement-breakpoint
CREATE TABLE "workspace_tasks" (
	"attempt_id" uuid NOT NULL,
	"generation" integer NOT NULL,
	"launch_id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"cluster" text NOT NULL,
	"definition" text NOT NULL,
	"subnet" text NOT NULL,
	"security_group" text NOT NULL,
	"task_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"requested_at" timestamp with time zone,
	"closed_at" timestamp with time zone,
	CONSTRAINT "workspace_tasks_attempt_id_generation_pk" PRIMARY KEY("attempt_id","generation"),
	CONSTRAINT "workspace_tasks_launch_id_unique" UNIQUE("launch_id"),
	CONSTRAINT "workspace_tasks_task_id_unique" UNIQUE("task_id")
);
--> statement-breakpoint
CREATE TABLE "workspace_tickets" (
	"hash" text PRIMARY KEY NOT NULL,
	"attempt_id" uuid NOT NULL,
	"generation" integer NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "workspaces" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"problem_id" text NOT NULL,
	"state" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ended_at" timestamp with time zone,
	"consent_version" text NOT NULL,
	"consent_at" timestamp with time zone NOT NULL,
	"training" boolean NOT NULL,
	"duration_seconds" integer NOT NULL,
	"submission_limit" integer NOT NULL,
	"materials_key" text NOT NULL,
	"generation" integer DEFAULT 1 NOT NULL,
	"task_id" text,
	"login_ready" boolean DEFAULT false NOT NULL,
	"prepare_until" timestamp with time zone,
	"extended" boolean DEFAULT false NOT NULL,
	"provider" text,
	"model" text,
	"started_at" timestamp with time zone,
	"deadline_at" timestamp with time zone,
	"disconnected_at" timestamp with time zone,
	"paused_at" timestamp with time zone,
	"fault_at" timestamp with time zone,
	"recoveries" integer DEFAULT 0 NOT NULL,
	"backup_error_at" timestamp with time zone,
	"heartbeat_at" timestamp with time zone,
	"last_checkpoint" text,
	"previous_checkpoint" text,
	"last_valid" text,
	"last_valid_at" timestamp with time zone,
	"submission_id" uuid,
	"submitting_at" timestamp with time zone,
	"submission_ref" text,
	"fallback_at" timestamp with time zone,
	"logs_incomplete" boolean DEFAULT false NOT NULL,
	"last_sequence" integer DEFAULT 0 NOT NULL,
	"last_batch" integer DEFAULT 0 NOT NULL,
	"notice" text,
	"lease" uuid,
	"lease_until" timestamp with time zone,
	"wake_at" timestamp with time zone DEFAULT now(),
	"cleaned_at" timestamp with time zone,
	CONSTRAINT "workspaces_submission_id_unique" UNIQUE("submission_id"),
	CONSTRAINT "workspaces_state_check" CHECK ("workspaces"."state" in ('PREPARING','READY','RUNNING','SAVING','AWAY','RECOVERING','SUBMITTING','SUBMITTED','ABANDONED','INVALIDATED')),
	CONSTRAINT "workspaces_end_check" CHECK (("workspaces"."ended_at" is not null) = ("workspaces"."state" in ('SUBMITTED','ABANDONED','INVALIDATED'))),
	CONSTRAINT "workspaces_limit_check" CHECK ("workspaces"."duration_seconds">0 and "workspaces"."submission_limit" between 1 and 1073741824)
);
--> statement-breakpoint
ALTER TABLE "workspace_batches" ADD CONSTRAINT "workspace_batches_attempt_id_workspaces_id_fk" FOREIGN KEY ("attempt_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workspace_consents" ADD CONSTRAINT "workspace_consents_user_id_identity_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."identity_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workspace_requests" ADD CONSTRAINT "workspace_requests_user_id_identity_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."identity_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workspace_requests" ADD CONSTRAINT "workspace_requests_attempt_id_workspaces_id_fk" FOREIGN KEY ("attempt_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workspace_tasks" ADD CONSTRAINT "workspace_tasks_attempt_id_workspaces_id_fk" FOREIGN KEY ("attempt_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workspace_tickets" ADD CONSTRAINT "workspace_tickets_attempt_id_workspaces_id_fk" FOREIGN KEY ("attempt_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workspaces" ADD CONSTRAINT "workspaces_user_id_identity_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."identity_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "workspace_event_start" ON "workspace_batches" USING btree ("attempt_id","first_sequence");--> statement-breakpoint
CREATE INDEX "workspace_request_attempt" ON "workspace_requests" USING btree ("attempt_id");--> statement-breakpoint
CREATE INDEX "workspace_ticket_expiry" ON "workspace_tickets" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "workspace_ticket_attempt" ON "workspace_tickets" USING btree ("attempt_id");--> statement-breakpoint
CREATE UNIQUE INDEX "workspaces_active_member" ON "workspaces" USING btree ("user_id") WHERE "workspaces"."ended_at" is null;--> statement-breakpoint
CREATE INDEX "workspaces_history" ON "workspaces" USING btree ("user_id","problem_id","created_at");--> statement-breakpoint
CREATE INDEX "workspaces_due" ON "workspaces" USING btree ("wake_at") WHERE "workspaces"."cleaned_at" is null;