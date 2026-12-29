-- 이미 등록한 공고의 표시 이름을 보존한다. 새 공고에는 접두어를 붙이지 않는다.
UPDATE "openings"
SET "title" = '[' || "recruitment_type" || '] ' || "title", "revision" = "revision" + 1
WHERE left(ltrim("title"), 1) <> '[' AND char_length("title") <= 113;
--> statement-breakpoint
ALTER TABLE "openings" DROP CONSTRAINT "openings_recruitment_type";--> statement-breakpoint
ALTER TABLE "openings" DROP COLUMN "recruitment_type";