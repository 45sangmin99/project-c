CREATE TABLE "problem_ratings" (
	"attempt_id" uuid PRIMARY KEY NOT NULL,
	"stars" integer NOT NULL,
	"review" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "problem_ratings_stars" CHECK ("problem_ratings"."stars" between 1 and 5)
);
--> statement-breakpoint
CREATE TABLE "problem_files" (
	"version_id" uuid NOT NULL,
	"path" text NOT NULL,
	"name" text NOT NULL,
	"kind" text NOT NULL,
	"size" integer NOT NULL,
	"sha256" text NOT NULL,
	"object_key" text NOT NULL,
	"upload_id" uuid,
	CONSTRAINT "problem_files_version_id_path_pk" PRIMARY KEY("version_id","path"),
	CONSTRAINT "problem_files_kind" CHECK ("problem_files"."kind" in ('starter','statement','data','correct','wrong')),
	CONSTRAINT "problem_files_size" CHECK ("problem_files"."size" between 0 and 104857600)
);
--> statement-breakpoint
CREATE TABLE "problem_publication_actions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"actor_id" uuid NOT NULL,
	"version_id" uuid NOT NULL,
	"previous_id" uuid,
	"action" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "problem_publication_action" CHECK (("problem_publication_actions"."action"='retry' and "problem_publication_actions"."previous_id" is null) or ("problem_publication_actions"."action"='restore' and "problem_publication_actions"."previous_id" is not null))
);
--> statement-breakpoint
CREATE TABLE "problem_revisions" (
	"draft_id" uuid PRIMARY KEY NOT NULL,
	"parent_id" uuid NOT NULL
);
--> statement-breakpoint
CREATE TABLE "problem_version_secrets" (
	"version_id" uuid PRIMARY KEY NOT NULL,
	"conditions" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"original" text
);
--> statement-breakpoint
CREATE TABLE "problem_uploads" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_id" uuid NOT NULL,
	"scope" text NOT NULL,
	"path" text NOT NULL,
	"size" integer NOT NULL,
	"sha256" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"verified_at" timestamp with time zone,
	CONSTRAINT "problem_uploads_scope" CHECK ("problem_uploads"."scope" in ('starter','hidden')),
	CONSTRAINT "problem_uploads_size" CHECK ("problem_uploads"."size" between 1 and 104857600)
);
--> statement-breakpoint
CREATE TABLE "problem_versions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"problem_id" text NOT NULL,
	"number" integer NOT NULL,
	"manuscript_id" uuid,
	"state" text NOT NULL,
	"title" text NOT NULL,
	"client" text NOT NULL,
	"job" text NOT NULL,
	"audience" text NOT NULL,
	"difficulty" text,
	"request" text NOT NULL,
	"duration_seconds" integer NOT NULL,
	"submission_limit" integer DEFAULT 104857600 NOT NULL,
	"details" jsonb NOT NULL,
	"source_url" text,
	"rights" text NOT NULL,
	"rights_basis" text NOT NULL,
	"checked_at" timestamp with time zone NOT NULL,
	"materials_key" text,
	"failure" text,
	"lease" uuid,
	"lease_until" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"published_at" timestamp with time zone,
	CONSTRAINT "problem_versions_manuscript_id_unique" UNIQUE("manuscript_id"),
	CONSTRAINT "problem_versions_state" CHECK ("problem_versions"."state" in ('PREPARING','FAILED','PUBLISHED') and ("problem_versions"."state"='PUBLISHED')=("problem_versions"."published_at" is not null)),
	CONSTRAINT "problem_versions_limits" CHECK ("problem_versions"."number">0 and "problem_versions"."duration_seconds">0 and "problem_versions"."submission_limit" between 1 and 1073741824),
	CONSTRAINT "problem_versions_rights" CHECK ("problem_versions"."rights" in ('unverified','refused','storage','serve')),
	CONSTRAINT "problem_versions_details" CHECK (jsonb_typeof("problem_versions"."details")='object'),
	CONSTRAINT "problem_versions_materials" CHECK ("problem_versions"."manuscript_id" is null or "problem_versions"."state"<>'PUBLISHED' or "problem_versions"."materials_key" is not null)
);
--> statement-breakpoint
CREATE TABLE "problems" (
	"id" text PRIMARY KEY NOT NULL,
	"source" text NOT NULL,
	"listed" boolean DEFAULT false NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"current_version_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "problems_listed_version" CHECK (not "problems"."listed" or "problems"."current_version_id" is not null)
);
--> statement-breakpoint
ALTER TABLE "workspaces" ADD COLUMN "problem_version_id" uuid;--> statement-breakpoint
ALTER TABLE "problem_ratings" ADD CONSTRAINT "problem_ratings_attempt_id_workspaces_id_fk" FOREIGN KEY ("attempt_id") REFERENCES "public"."workspaces"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "problem_files" ADD CONSTRAINT "problem_files_version_id_problem_versions_id_fk" FOREIGN KEY ("version_id") REFERENCES "public"."problem_versions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "problem_files" ADD CONSTRAINT "problem_files_upload_id_problem_uploads_id_fk" FOREIGN KEY ("upload_id") REFERENCES "public"."problem_uploads"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "problem_publication_actions" ADD CONSTRAINT "problem_publication_actions_actor_id_identity_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."identity_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "problem_publication_actions" ADD CONSTRAINT "problem_publication_actions_version_id_problem_versions_id_fk" FOREIGN KEY ("version_id") REFERENCES "public"."problem_versions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "problem_publication_actions" ADD CONSTRAINT "problem_publication_actions_previous_id_problem_versions_id_fk" FOREIGN KEY ("previous_id") REFERENCES "public"."problem_versions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "problem_revisions" ADD CONSTRAINT "problem_revisions_draft_id_authored_problems_id_fk" FOREIGN KEY ("draft_id") REFERENCES "public"."authored_problems"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "problem_revisions" ADD CONSTRAINT "problem_revisions_parent_id_problem_versions_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."problem_versions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "problem_version_secrets" ADD CONSTRAINT "problem_version_secrets_version_id_problem_versions_id_fk" FOREIGN KEY ("version_id") REFERENCES "public"."problem_versions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "problem_uploads" ADD CONSTRAINT "problem_uploads_owner_id_identity_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."identity_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "problem_versions" ADD CONSTRAINT "problem_versions_problem_id_problems_id_fk" FOREIGN KEY ("problem_id") REFERENCES "public"."problems"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "problem_versions" ADD CONSTRAINT "problem_versions_manuscript_id_authored_problems_id_fk" FOREIGN KEY ("manuscript_id") REFERENCES "public"."authored_problems"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "problems" ADD CONSTRAINT "problems_current_version_id_problem_versions_id_fk" FOREIGN KEY ("current_version_id") REFERENCES "public"."problem_versions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "problem_files_upload" ON "problem_files" USING btree ("upload_id");--> statement-breakpoint
CREATE INDEX "problem_revisions_parent" ON "problem_revisions" USING btree ("parent_id");--> statement-breakpoint
CREATE INDEX "problem_uploads_owner" ON "problem_uploads" USING btree ("owner_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "problem_versions_number" ON "problem_versions" USING btree ("problem_id","number");--> statement-breakpoint
CREATE INDEX "problem_versions_pending" ON "problem_versions" USING btree ("state","lease_until","created_at");--> statement-breakpoint
CREATE INDEX "problems_listed_position" ON "problems" USING btree ("listed","position");--> statement-breakpoint
CREATE UNIQUE INDEX "problems_current" ON "problems" USING btree ("current_version_id");--> statement-breakpoint
ALTER TABLE "workspaces" ADD CONSTRAINT "workspaces_problem_version_id_problem_versions_id_fk" FOREIGN KEY ("problem_version_id") REFERENCES "public"."problem_versions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "workspaces_version" ON "workspaces" USING btree ("problem_version_id");