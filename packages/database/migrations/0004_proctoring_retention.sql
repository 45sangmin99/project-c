ALTER TABLE "proctoring_sessions" ADD COLUMN "files_expire_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "proctoring_sessions" ADD COLUMN "files_discard_reason" text;--> statement-breakpoint
ALTER TABLE "proctoring_sessions" ADD COLUMN "files_deleted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "proctoring_sessions" ADD COLUMN "files_swept_at" timestamp with time zone;--> statement-breakpoint
-- 이미 시작한 감독도 시작한 때부터 14일로 계산한다. 제약을 걸기 전에 채운다.
UPDATE "proctoring_sessions" SET "files_expire_at" = "started_at" + interval '14 days' WHERE "started_at" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "proctoring_sessions_files_expire_at_index" ON "proctoring_sessions" USING btree ("files_expire_at") WHERE "proctoring_sessions"."files_swept_at" is null;--> statement-breakpoint
ALTER TABLE "proctoring_sessions" ADD CONSTRAINT "proctoring_sessions_files_expire_at_check" CHECK ("proctoring_sessions"."started_at" is null or "proctoring_sessions"."files_expire_at" is not null);--> statement-breakpoint
ALTER TABLE "proctoring_sessions" ADD CONSTRAINT "proctoring_sessions_files_discard_reason_check" CHECK ("proctoring_sessions"."files_discard_reason" in ('expired', 'reviewed'));--> statement-breakpoint
ALTER TABLE "proctoring_sessions" ADD CONSTRAINT "proctoring_sessions_files_deleted_at_check" CHECK ("proctoring_sessions"."files_deleted_at" is null or "proctoring_sessions"."files_discard_reason" is not null);