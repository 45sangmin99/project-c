CREATE TABLE "exam_reports" (
	"invite_id" uuid PRIMARY KEY NOT NULL,
	"evidence" jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "hiring_entries" (
	"person_id" uuid PRIMARY KEY NOT NULL,
	"round_id" uuid NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"reminded_at" timestamp with time zone,
	"state" text DEFAULT '미응시' NOT NULL,
	"report" jsonb,
	CONSTRAINT "entry_period" CHECK ("hiring_entries"."starts_at"<"hiring_entries"."ends_at"),
	CONSTRAINT "entry_report" CHECK (("hiring_entries"."state"='채점 완료') = ("hiring_entries"."report" is not null))
);
--> statement-breakpoint
CREATE TABLE "hiring_rounds" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"job_id" uuid NOT NULL,
	"title" text NOT NULL,
	"definition" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "applications" ADD COLUMN "application_text" text;--> statement-breakpoint
ALTER TABLE "applications" ADD COLUMN "profile" jsonb;--> statement-breakpoint
ALTER TABLE "applications" ADD COLUMN "memo" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "openings" ADD COLUMN "department" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "openings" ADD COLUMN "experience" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "openings" ADD COLUMN "employment" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "openings" ADD COLUMN "intake" text;--> statement-breakpoint
ALTER TABLE "exam_reports" ADD CONSTRAINT "exam_reports_invite_id_exam_invites_id_fk" FOREIGN KEY ("invite_id") REFERENCES "public"."exam_invites"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hiring_entries" ADD CONSTRAINT "hiring_entries_person_id_applications_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."applications"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hiring_entries" ADD CONSTRAINT "hiring_entries_round_id_hiring_rounds_id_fk" FOREIGN KEY ("round_id") REFERENCES "public"."hiring_rounds"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hiring_rounds" ADD CONSTRAINT "hiring_rounds_job_id_openings_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."openings"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "hiring_entries_round_idx" ON "hiring_entries" USING btree ("round_id");--> statement-breakpoint
CREATE INDEX "hiring_rounds_job_idx" ON "hiring_rounds" USING btree ("job_id");--> statement-breakpoint
ALTER TABLE "openings" ADD CONSTRAINT "openings_intake" CHECK ("openings"."intake" in ('접수 예정','접수 중','접수 마감'));