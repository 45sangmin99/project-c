CREATE TABLE "proctoring_events" (
	"id" uuid PRIMARY KEY NOT NULL,
	"session_id" uuid NOT NULL,
	"type" text NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"ended_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "proctoring_events_type_check" CHECK ("proctoring_events"."type" in ('window-left', 'monitor-added'))
);
--> statement-breakpoint
CREATE TABLE "proctoring_photos" (
	"id" uuid PRIMARY KEY NOT NULL,
	"session_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"mime_type" text NOT NULL,
	"byte_size" integer NOT NULL,
	"uploaded_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "proctoring_photos_kind_check" CHECK ("proctoring_photos"."kind" in ('face', 'id-card', 'desk', 'placement'))
);
--> statement-breakpoint
CREATE TABLE "proctoring_verdicts" (
	"session_id" uuid NOT NULL,
	"flag_key" text NOT NULL,
	"verdict" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "proctoring_verdicts_session_id_flag_key_pk" PRIMARY KEY("session_id","flag_key"),
	CONSTRAINT "proctoring_verdicts_verdict_check" CHECK ("proctoring_verdicts"."verdict" in ('ok', 'suspicious'))
);
--> statement-breakpoint
ALTER TABLE "proctoring_segments" ADD COLUMN "face_counts" integer[];--> statement-breakpoint
ALTER TABLE "proctoring_segments" ADD COLUMN "analysis_failures" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "proctoring_sessions" ADD COLUMN "phone_pairing_hash" text;--> statement-breakpoint
ALTER TABLE "proctoring_sessions" ADD COLUMN "phone_access_hash" text;--> statement-breakpoint
ALTER TABLE "proctoring_sessions" ADD COLUMN "phone_seen_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "proctoring_events" ADD CONSTRAINT "proctoring_events_session_id_proctoring_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."proctoring_sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "proctoring_photos" ADD CONSTRAINT "proctoring_photos_session_id_proctoring_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."proctoring_sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "proctoring_verdicts" ADD CONSTRAINT "proctoring_verdicts_session_id_proctoring_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."proctoring_sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "proctoring_events_session_id_started_at_index" ON "proctoring_events" USING btree ("session_id","started_at");--> statement-breakpoint
CREATE INDEX "proctoring_photos_session_id_index" ON "proctoring_photos" USING btree ("session_id");--> statement-breakpoint
CREATE INDEX "proctoring_segments_analysis_queue_index" ON "proctoring_segments" USING btree ("uploaded_at") WHERE "proctoring_segments"."channel" = 'camera' and "proctoring_segments"."uploaded_at" is not null and "proctoring_segments"."face_counts" is null;--> statement-breakpoint
ALTER TABLE "proctoring_sessions" ADD CONSTRAINT "proctoring_sessions_phone_pairing_hash_unique" UNIQUE("phone_pairing_hash");