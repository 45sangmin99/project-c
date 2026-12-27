CREATE TABLE "attempt_snapshots" (
	"user_id" uuid NOT NULL,
	"key" text NOT NULL,
	"state" text,
	"value" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "attempt_snapshots_user_id_key_pk" PRIMARY KEY("user_id","key"),
	CONSTRAINT "attempt_snapshots_state_check" CHECK ("attempt_snapshots"."state" in ('paused','in-progress','submitted','completed')),
	CONSTRAINT "attempt_snapshots_value_check" CHECK (jsonb_typeof("attempt_snapshots"."value") = 'object')
);
--> statement-breakpoint
CREATE TABLE "identity_sessions" (
	"token_hash" text PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "identity_users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"provider" text NOT NULL,
	"subject" text NOT NULL,
	"name" text NOT NULL,
	CONSTRAINT "identity_users_provider_subject_unique" UNIQUE("provider","subject"),
	CONSTRAINT "identity_users_provider_check" CHECK ("identity_users"."provider" in ('google', 'github'))
);
--> statement-breakpoint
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
CREATE TABLE "proctoring_phones" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "proctoring_phones_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"session_id" uuid NOT NULL,
	"access_token_hash" text NOT NULL,
	"seen_at" timestamp with time zone,
	"replaced_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "proctoring_phones_access_token_hash_unique" UNIQUE("access_token_hash")
);
--> statement-breakpoint
CREATE TABLE "proctoring_photos" (
	"id" uuid PRIMARY KEY NOT NULL,
	"session_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"mime_type" text NOT NULL,
	"byte_size" integer NOT NULL,
	"uploaded_at" timestamp with time zone,
	"found_objects" jsonb,
	"face_match" jsonb,
	"dismissed_indexes" integer[] DEFAULT '{}'::integer[] NOT NULL,
	"accepted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "proctoring_photos_kind_check" CHECK ("proctoring_photos"."kind" in ('face', 'id-card', 'desk', 'placement'))
);
--> statement-breakpoint
CREATE TABLE "proctoring_segments" (
	"id" uuid PRIMARY KEY NOT NULL,
	"session_id" uuid NOT NULL,
	"channel" text NOT NULL,
	"mime_type" text NOT NULL,
	"byte_size" integer NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"duration_ms" integer NOT NULL,
	"uploaded_at" timestamp with time zone,
	"face_counts" integer[],
	"face_similarity" real,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "proctoring_segments_channel_check" CHECK ("proctoring_segments"."channel" in ('camera', 'screen', 'phone'))
);
--> statement-breakpoint
CREATE TABLE "proctoring_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"mode" text NOT NULL,
	"problem_id" text NOT NULL,
	"invite_token" text,
	"access_token_hash" text NOT NULL,
	"phone_pairing_hash" text,
	"phone_pairing_expires_at" timestamp with time zone,
	"desk_cleared_at" timestamp with time zone,
	"placement_shot_id" uuid,
	"placement_shot_at" timestamp with time zone,
	"started_at" timestamp with time zone,
	"ended_at" timestamp with time zone,
	"expires_at" timestamp with time zone NOT NULL,
	"files_expire_at" timestamp with time zone,
	"files_discard_reason" text,
	"files_deleted_at" timestamp with time zone,
	"files_swept_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "proctoring_sessions_phone_pairing_hash_unique" UNIQUE("phone_pairing_hash"),
	CONSTRAINT "proctoring_sessions_mode_check" CHECK (("proctoring_sessions"."mode" = 'exam' and "proctoring_sessions"."invite_token" is not null) or ("proctoring_sessions"."mode" = 'practice' and "proctoring_sessions"."invite_token" is null)),
	CONSTRAINT "proctoring_sessions_phone_pairing_check" CHECK (("proctoring_sessions"."phone_pairing_hash" is null) = ("proctoring_sessions"."phone_pairing_expires_at" is null)),
	CONSTRAINT "proctoring_sessions_files_expire_at_check" CHECK ("proctoring_sessions"."started_at" is null or "proctoring_sessions"."files_expire_at" is not null),
	CONSTRAINT "proctoring_sessions_files_discard_reason_check" CHECK ("proctoring_sessions"."files_discard_reason" in ('expired', 'reviewed')),
	CONSTRAINT "proctoring_sessions_files_deleted_at_check" CHECK ("proctoring_sessions"."files_deleted_at" is null or "proctoring_sessions"."files_discard_reason" is not null)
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
ALTER TABLE "attempt_snapshots" ADD CONSTRAINT "attempt_snapshots_user_id_identity_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."identity_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "identity_sessions" ADD CONSTRAINT "identity_sessions_user_id_identity_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."identity_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "proctoring_events" ADD CONSTRAINT "proctoring_events_session_id_proctoring_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."proctoring_sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "proctoring_phones" ADD CONSTRAINT "proctoring_phones_session_id_proctoring_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."proctoring_sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "proctoring_photos" ADD CONSTRAINT "proctoring_photos_session_id_proctoring_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."proctoring_sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "proctoring_segments" ADD CONSTRAINT "proctoring_segments_session_id_proctoring_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."proctoring_sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "proctoring_verdicts" ADD CONSTRAINT "proctoring_verdicts_session_id_proctoring_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."proctoring_sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "identity_sessions_user_idx" ON "identity_sessions" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "identity_sessions_expiry_idx" ON "identity_sessions" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "proctoring_events_session_id_started_at_index" ON "proctoring_events" USING btree ("session_id","started_at");--> statement-breakpoint
CREATE INDEX "proctoring_phones_session_id_index" ON "proctoring_phones" USING btree ("session_id");--> statement-breakpoint
CREATE UNIQUE INDEX "proctoring_phones_current_unique" ON "proctoring_phones" USING btree ("session_id") WHERE "proctoring_phones"."replaced_at" is null;--> statement-breakpoint
CREATE INDEX "proctoring_photos_session_id_index" ON "proctoring_photos" USING btree ("session_id");--> statement-breakpoint
CREATE INDEX "proctoring_segments_session_id_started_at_index" ON "proctoring_segments" USING btree ("session_id","started_at");--> statement-breakpoint
CREATE INDEX "proctoring_sessions_invite_token_index" ON "proctoring_sessions" USING btree ("invite_token");--> statement-breakpoint
CREATE INDEX "proctoring_sessions_expires_at_index" ON "proctoring_sessions" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "proctoring_sessions_files_expire_at_index" ON "proctoring_sessions" USING btree ("files_expire_at") WHERE "proctoring_sessions"."files_swept_at" is null;