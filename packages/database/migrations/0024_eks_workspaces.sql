CREATE TABLE "workspace_runtime_controls" (
	"runtime_id" text PRIMARY KEY NOT NULL,
	"drain_owner" text,
	"changed_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "workspaces" DROP CONSTRAINT "workspaces_state_check";--> statement-breakpoint
ALTER TABLE "workspaces" DROP CONSTRAINT "workspaces_end_check";--> statement-breakpoint
ALTER TABLE "workspace_tasks" ALTER COLUMN "cluster" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "workspace_tasks" ALTER COLUMN "definition" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "workspace_tasks" ALTER COLUMN "subnet" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "workspace_tasks" ALTER COLUMN "security_group" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "workspace_tasks" ADD COLUMN "pod_spec" jsonb;--> statement-breakpoint
ALTER TABLE "workspace_tasks" ADD COLUMN "internal_ip" text;--> statement-breakpoint
ALTER TABLE "workspace_tasks" ADD COLUMN "ready" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "workspace_tasks" ADD COLUMN "stage" text;--> statement-breakpoint
ALTER TABLE "workspaces" ADD COLUMN "queue_order" bigint NOT NULL GENERATED ALWAYS AS IDENTITY (sequence name "workspaces_queue_order_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1);--> statement-breakpoint
ALTER TABLE "workspaces" ADD COLUMN "system_checked_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "workspaces" ADD COLUMN "runtime_id" text;--> statement-breakpoint
ALTER TABLE "workspaces" ADD COLUMN "review_seen_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "workspaces" ADD COLUMN "runtime" text DEFAULT 'ecs' NOT NULL;--> statement-breakpoint
CREATE INDEX "workspaces_queue" ON "workspaces" USING btree ("queue_order") WHERE "workspaces"."state"='QUEUED';--> statement-breakpoint
CREATE INDEX "workspaces_review_due" ON "workspaces" USING btree ("review_seen_at") WHERE "workspaces"."review_seen_at" is not null;--> statement-breakpoint
ALTER TABLE "workspace_tasks" ADD CONSTRAINT "workspace_tasks_route_check" CHECK (not "workspace_tasks"."ready" or ("workspace_tasks"."internal_ip" is not null and "workspace_tasks"."task_id" is not null and "workspace_tasks"."closed_at" is null));--> statement-breakpoint
ALTER TABLE "workspace_tasks" ADD CONSTRAINT "workspace_tasks_stage_check" CHECK ("workspace_tasks"."stage" in ('placing','downloading','connecting'));--> statement-breakpoint
ALTER TABLE "workspace_tasks" ADD CONSTRAINT "workspace_tasks_engine_check" CHECK ("workspace_tasks"."pod_spec" is not null or ("workspace_tasks"."cluster" is not null and "workspace_tasks"."definition" is not null and "workspace_tasks"."subnet" is not null and "workspace_tasks"."security_group" is not null));--> statement-breakpoint
ALTER TABLE "workspaces" ADD CONSTRAINT "workspaces_runtime_check" CHECK ("workspaces"."runtime" in ('ecs','kubernetes'));--> statement-breakpoint
ALTER TABLE "workspaces" ADD CONSTRAINT "workspaces_state_check" CHECK ("workspaces"."state" in ('QUEUED','PREPARING','READY','RUNNING','SAVING','AWAY','RECOVERING','SUBMITTING','SUBMITTED','ABANDONED','INVALIDATED','INCOMPLETE'));--> statement-breakpoint
ALTER TABLE "workspaces" ADD CONSTRAINT "workspaces_end_check" CHECK (("workspaces"."ended_at" is not null) = ("workspaces"."state" in ('SUBMITTED','ABANDONED','INVALIDATED','INCOMPLETE')));