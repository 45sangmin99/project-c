CREATE TABLE "proctoring_segments" (
	"id" uuid PRIMARY KEY NOT NULL,
	"session_id" uuid NOT NULL,
	"channel" text NOT NULL,
	"mime_type" text NOT NULL,
	"byte_size" integer NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"duration_ms" integer NOT NULL,
	"uploaded_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "proctoring_segments_channel_check" CHECK ("proctoring_segments"."channel" in ('camera', 'screen', 'phone'))
);
--> statement-breakpoint
CREATE TABLE "proctoring_sessions" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"mode" text NOT NULL,
	"problem_id" text NOT NULL,
	"invite_token" text,
	"access_token_hash" text NOT NULL,
	"started_at" timestamp with time zone,
	"ended_at" timestamp with time zone,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "proctoring_sessions_mode_check" CHECK (("proctoring_sessions"."mode" = 'exam' and "proctoring_sessions"."invite_token" is not null) or ("proctoring_sessions"."mode" = 'practice' and "proctoring_sessions"."invite_token" is null))
);
--> statement-breakpoint
ALTER TABLE "proctoring_segments" ADD CONSTRAINT "proctoring_segments_session_id_proctoring_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."proctoring_sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "proctoring_segments_session_id_started_at_index" ON "proctoring_segments" USING btree ("session_id","started_at");--> statement-breakpoint
CREATE INDEX "proctoring_sessions_invite_token_index" ON "proctoring_sessions" USING btree ("invite_token");--> statement-breakpoint
CREATE INDEX "proctoring_sessions_expires_at_index" ON "proctoring_sessions" USING btree ("expires_at");