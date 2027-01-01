CREATE TABLE "hiring_trials" (
	"person_id" uuid PRIMARY KEY NOT NULL,
	"token" uuid DEFAULT gen_random_uuid() NOT NULL,
	"sent_at" timestamp with time zone DEFAULT now() NOT NULL,
	"started_at" timestamp with time zone,
	"submitted_at" timestamp with time zone,
	"prompt" text,
	"total" integer,
	CONSTRAINT "hiring_trials_token_unique" UNIQUE("token")
);
--> statement-breakpoint
ALTER TABLE "hiring_trials" ADD CONSTRAINT "hiring_trials_person_id_applications_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."applications"("id") ON DELETE cascade ON UPDATE no action;