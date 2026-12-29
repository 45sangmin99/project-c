CREATE TABLE "workspace_written_reviews" (
	"attempt_id" uuid PRIMARY KEY NOT NULL,
	"answer" text NOT NULL,
	"file" text NOT NULL,
	"report" jsonb NOT NULL
);
--> statement-breakpoint
ALTER TABLE "workspace_written_reviews" ADD CONSTRAINT "workspace_written_reviews_attempt_id_workspaces_id_fk" FOREIGN KEY ("attempt_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;