import { randomBytes } from 'node:crypto';
import { sql } from 'drizzle-orm';
import type { Database } from './client.js';
import { examInvites, exams, organizations } from './schema/index.js';

// 발표와 개발에 쓰는 예시 기업. 여러 번 넣어도 한 번만 들어간다.
// 화면의 예시 채점 결과가 이 ID로 지원자를 찾으므로 apps/web/src/app/sample-ids.ts와 함께 고친다.

const createSampleId = (number: number): string =>
  `00000000-0000-4000-8000-${number.toString(16).padStart(12, '0')}`;

export const SAMPLE_ORGANIZATION_ID = createSampleId(0x1000);
/** 지원자 a는 0x101, b는 0x102이다. */
const createApplicantId = (letter: string): string =>
  createSampleId(0x100 + letter.charCodeAt(0) - 96);

/** 짐작할 수 없는 응시 링크의 값 */
export function createInviteToken(): string {
  return randomBytes(24).toString('base64url');
}

const SHARED = {
  organizationId: SAMPLE_ORGANIZATION_ID,
  weights: {
    설계: 20,
    결과물: 20,
    '리소스 활용': 10,
    이해도: 15,
    검증: 20,
    소통: 15,
  },
  retentionDays: 90,
};

interface FinishedApplicant {
  readonly letter: string;
  readonly examId: string;
  /** 마친 시각을 나타내는 SQL */
  readonly finishedAt: ReturnType<typeof sql>;
  readonly usedMinutes: number;
}

const finishedOn = (date: string) => sql`${`${date} 15:00+09`}::timestamptz`;
const daysAgo = (days: number) => sql`now() - make_interval(days => ${days})`;

export async function insertSampleCompany(db: Database): Promise<void> {
  const [open, internship, data] = [1, 3, 4].map(createSampleId);
  const finished: readonly FinishedApplicant[] = [
    { letter: 'a', examId: open, finishedAt: daysAgo(4), usedMinutes: 74 },
    { letter: 'b', examId: open, finishedAt: daysAgo(1), usedMinutes: 88 },
    {
      letter: 'g',
      examId: internship,
      finishedAt: finishedOn('2026-10-20'),
      usedMinutes: 112,
    },
    {
      letter: 'd',
      examId: data,
      finishedAt: finishedOn('2026-11-18'),
      usedMinutes: 81,
    },
    {
      letter: 'e',
      examId: data,
      finishedAt: finishedOn('2026-11-23'),
      usedMinutes: 90,
    },
    {
      letter: 'f',
      examId: data,
      finishedAt: finishedOn('2026-11-27'),
      usedMinutes: 77,
    },
  ];
  const waiting = [
    { letter: 'c', examId: open },
    { letter: 'h', examId: internship },
  ];
  await db.transaction(async (tx) => {
    await tx
      .insert(organizations)
      .values({
        id: SAMPLE_ORGANIZATION_ID,
        name: '[기업 이름]',
        contact: '[채용 담당자 연락처]',
      })
      .onConflictDoNothing();
    await tx
      .insert(exams)
      .values([
        {
          ...SHARED,
          id: open,
          name: '백엔드 개발자 1차 시험',
          problemId: '1003',
          problemTitle: '중복 주문을 걸러 매출 집계하기',
          timeLimitMinutes: 90,
          isProctored: true,
          startsOn: sql`current_date - 7`,
          endsOn: sql`current_date + 30`,
        },
        {
          ...SHARED,
          id: internship,
          name: '백엔드 인턴 시험',
          problemId: '1005',
          problemTitle: '보강 수업 시간표 짜기',
          timeLimitMinutes: 120,
          isProctored: false,
          startsOn: '2026-10-12',
          endsOn: '2026-10-25',
        },
        {
          ...SHARED,
          id: data,
          name: '데이터 엔지니어 1차 시험',
          problemId: '1002',
          problemTitle: '갑자기 사라진 주문을 찾아라',
          timeLimitMinutes: 90,
          isProctored: false,
          startsOn: '2026-11-16',
          endsOn: '2026-11-29',
        },
      ])
      .onConflictDoNothing();
    await tx
      .insert(examInvites)
      .values([
        ...finished.map(({ letter, examId, finishedAt, usedMinutes }) => ({
          id: createApplicantId(letter),
          examId,
          token: createInviteToken(),
          applicantName: `지원자 ${letter.toUpperCase()}`,
          state: 'completed' as const,
          startedAt: sql`${finishedAt} - make_interval(mins => ${usedMinutes})`,
          finishedAt,
        })),
        ...waiting.map(({ letter, examId }) => ({
          id: createApplicantId(letter),
          examId,
          token: createInviteToken(),
          applicantName: `지원자 ${letter.toUpperCase()}`,
        })),
      ])
      .onConflictDoNothing();
  });
}
