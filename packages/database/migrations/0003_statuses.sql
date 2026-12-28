CREATE TABLE "proctoring_statuses" (
	"session_id" uuid PRIMARY KEY NOT NULL,
	"computer_seen_at" timestamp with time zone,
	"recording_stopped_at" timestamp with time zone,
	"face_away_at" timestamp with time zone,
	"facts_version" integer DEFAULT 0 NOT NULL,
	"flags_version" integer DEFAULT 0 NOT NULL,
	"flag_count" integer DEFAULT 0 NOT NULL,
	"last_flag" jsonb
);
--> statement-breakpoint
ALTER TABLE "proctoring_statuses" ADD CONSTRAINT "proctoring_statuses_session_id_proctoring_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."proctoring_sessions"("id") ON DELETE cascade ON UPDATE no action;