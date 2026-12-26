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
ALTER TABLE "proctoring_sessions" ADD COLUMN "phone_pairing_expires_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "proctoring_phones" ADD CONSTRAINT "proctoring_phones_session_id_proctoring_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."proctoring_sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "proctoring_phones_session_id_index" ON "proctoring_phones" USING btree ("session_id");--> statement-breakpoint
CREATE UNIQUE INDEX "proctoring_phones_current_unique" ON "proctoring_phones" USING btree ("session_id") WHERE "proctoring_phones"."replaced_at" is null;--> statement-breakpoint
ALTER TABLE "proctoring_sessions" DROP COLUMN "phone_access_hash";--> statement-breakpoint
ALTER TABLE "proctoring_sessions" DROP COLUMN "phone_seen_at";--> statement-breakpoint
-- 만료 시각이 없는 토큰은 쓸 수 없으므로 제약을 걸기 전에 지운다.
UPDATE "proctoring_sessions" SET "phone_pairing_hash" = NULL WHERE "phone_pairing_hash" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "proctoring_sessions" ADD CONSTRAINT "proctoring_sessions_phone_pairing_check" CHECK (("proctoring_sessions"."phone_pairing_hash" is null) = ("proctoring_sessions"."phone_pairing_expires_at" is null));