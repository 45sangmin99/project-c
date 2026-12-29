CREATE TABLE "proctoring_access_logs" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "proctoring_access_logs_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"viewer_id" uuid NOT NULL,
	"invite_id" uuid NOT NULL,
	"action" text NOT NULL,
	"session_id" uuid,
	"file_id" uuid,
	"ip_address" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "proctoring_access_logs_action_check" CHECK ("proctoring_access_logs"."action" in ('record-viewed', 'photos-listed', 'video-played', 'photo-viewed', 'status-watched', 'verdict-set', 'review-completed'))
);
--> statement-breakpoint
ALTER TABLE "exam_consents" DROP CONSTRAINT "exam_consents_kind_check";--> statement-breakpoint
ALTER TABLE "exam_invites" ADD COLUMN "withdrawn_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "proctoring_access_logs" ADD CONSTRAINT "proctoring_access_logs_viewer_id_identity_users_id_fk" FOREIGN KEY ("viewer_id") REFERENCES "public"."identity_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "proctoring_access_logs" ADD CONSTRAINT "proctoring_access_logs_invite_id_exam_invites_id_fk" FOREIGN KEY ("invite_id") REFERENCES "public"."exam_invites"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "proctoring_access_logs_invite_id_index" ON "proctoring_access_logs" USING btree ("invite_id");--> statement-breakpoint
ALTER TABLE "exam_consents" ADD CONSTRAINT "exam_consents_kind_check" CHECK ("exam_consents"."kind" in ('records', 'recording', 'photos', 'face-match', 'desk'));--> statement-breakpoint
ALTER TABLE "exam_invites" ADD CONSTRAINT "exam_invites_withdrawn_check" CHECK ("exam_invites"."withdrawn_at" is null or "exam_invites"."user_id" is not null);--> statement-breakpoint
-- 이미 영상을 폐기한 감독에 남은 얼굴 비교 결과를 지운다. 앞으로는 API가 영상과 함께 지운다.
UPDATE "proctoring_segments" SET "face_similarity" = NULL FROM "proctoring_sessions" WHERE "proctoring_sessions"."id" = "proctoring_segments"."session_id" AND "proctoring_sessions"."files_deleted_at" IS NOT NULL AND "proctoring_segments"."face_similarity" IS NOT NULL;--> statement-breakpoint
UPDATE "proctoring_photos" SET "face_match" = NULL FROM "proctoring_sessions" WHERE "proctoring_sessions"."id" = "proctoring_photos"."session_id" AND "proctoring_sessions"."files_deleted_at" IS NOT NULL AND "proctoring_photos"."face_match" IS NOT NULL;
