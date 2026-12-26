ALTER TABLE "proctoring_photos" DROP CONSTRAINT "proctoring_photos_kind_check";--> statement-breakpoint
ALTER TABLE "proctoring_photos" ADD COLUMN "check_started_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "proctoring_photos" ADD COLUMN "check_failure" text;--> statement-breakpoint
ALTER TABLE "proctoring_photos" ADD COLUMN "found_objects" jsonb;--> statement-breakpoint
ALTER TABLE "proctoring_photos" ADD COLUMN "dismissed_indexes" integer[] DEFAULT '{}'::integer[] NOT NULL;--> statement-breakpoint
ALTER TABLE "proctoring_photos" ADD COLUMN "accepted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "proctoring_sessions" ADD COLUMN "cleared_items" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "proctoring_sessions" ADD COLUMN "placement_shot_id" uuid;--> statement-breakpoint
ALTER TABLE "proctoring_sessions" ADD COLUMN "placement_shot_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "proctoring_photos_check_queue_index" ON "proctoring_photos" USING btree ("uploaded_at") WHERE "proctoring_photos"."kind" in ('desk', 'placement') and "proctoring_photos"."found_objects" is null and "proctoring_photos"."check_failure" is null;--> statement-breakpoint
ALTER TABLE "proctoring_photos" ADD CONSTRAINT "proctoring_photos_check_failure_check" CHECK ("proctoring_photos"."check_failure" in ('unavailable', 'unreadable'));--> statement-breakpoint
ALTER TABLE "proctoring_photos" ADD CONSTRAINT "proctoring_photos_kind_check" CHECK ("proctoring_photos"."kind" in ('face', 'id-card', 'surroundings', 'desk', 'placement'));