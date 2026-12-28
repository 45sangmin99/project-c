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
ALTER TABLE "attempt_snapshots" ADD CONSTRAINT "attempt_snapshots_user_id_identity_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."identity_users"("id") ON DELETE cascade ON UPDATE no action;