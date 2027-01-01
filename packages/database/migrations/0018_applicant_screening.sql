ALTER TABLE "applications" ADD COLUMN "position" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "applications" ADD COLUMN "screening_score" integer;--> statement-breakpoint
ALTER TABLE "applications" ADD CONSTRAINT "applications_screening_score" CHECK ("applications"."screening_score" between 0 and 100);