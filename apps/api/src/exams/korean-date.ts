import { exams } from '@project-c/database';
import { sql } from 'drizzle-orm';

/** 시험 기간은 한국 날짜로 정한다. DB의 시간대 설정에 기대지 않는다. */
const koreanDate = sql`(now() at time zone 'Asia/Seoul')::date`;

/** 오늘. YYYY-MM-DD */
export const today = sql<string>`to_char(${koreanDate}, 'YYYY-MM-DD')`;

export const hasEnded = sql<boolean>`${koreanDate} > ${exams.endsOn}`;

export const isOpenToday = sql<boolean>`${koreanDate} between ${exams.startsOn} and ${exams.endsOn}`;
