ALTER TABLE "proctoring_photos" DROP CONSTRAINT "proctoring_photos_check_failure_check";--> statement-breakpoint
DROP INDEX "proctoring_photos_check_queue_index";--> statement-breakpoint
ALTER TABLE "proctoring_photos" ADD COLUMN "face_match" jsonb;--> statement-breakpoint
ALTER TABLE "proctoring_photos" DROP COLUMN "check_started_at";--> statement-breakpoint
ALTER TABLE "proctoring_photos" DROP COLUMN "check_failure";