CREATE TABLE "practice_goals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"axis" text NOT NULL,
	"goal" text NOT NULL,
	"problem_id" text NOT NULL,
	"based_on" uuid NOT NULL,
	"start_score" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"checked_on" uuid,
	"checks" integer DEFAULT 0 NOT NULL,
	"end_score" integer,
	"evidence" text,
	"is_achieved" boolean,
	"closed_at" timestamp with time zone,
	CONSTRAINT "practice_goals_axis_check" CHECK ("practice_goals"."axis" in ('기술','의도','인지')),
	CONSTRAINT "practice_goals_close_check" CHECK (("practice_goals"."closed_at" is null) = ("practice_goals"."is_achieved" is null)),
	CONSTRAINT "practice_goals_score_check" CHECK ("practice_goals"."start_score" between 0 and 100 and ("practice_goals"."end_score" is null or "practice_goals"."end_score" between 0 and 100))
);
--> statement-breakpoint
ALTER TABLE "practice_goals" ADD CONSTRAINT "practice_goals_user_id_identity_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."identity_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "practice_goals" ADD CONSTRAINT "practice_goals_based_on_workspaces_id_fk" FOREIGN KEY ("based_on") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "practice_goals" ADD CONSTRAINT "practice_goals_checked_on_workspaces_id_fk" FOREIGN KEY ("checked_on") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "practice_goals_open_member" ON "practice_goals" USING btree ("user_id") WHERE "practice_goals"."closed_at" is null;--> statement-breakpoint
CREATE INDEX "practice_goals_history" ON "practice_goals" USING btree ("user_id","created_at");