import 'server-only';
import {
  companyExamsSchema,
  type CompanyExamRecord,
  type ExamInvite,
  examInviteSchema,
} from '@project-c/contracts';
import { cookies } from 'next/headers';
import { cache } from 'react';
import { z } from 'zod';
import type { CompanyExam } from '@/components/company/exam';
import type { Invite } from '@/components/invite/invite';
import { SKILLS } from '@/components/report/skills';
import { getIdentityConfig } from './identity-config';

const LOCAL_API_ORIGIN = 'http://127.0.0.1:4000';
const TIMEOUT_MS = 10_000;

/** 지금 화면을 연 사람의 권한으로 API를 부른다. 다른 쿠키는 보내지 않는다. */
async function fetchApi(path: string): Promise<Response> {
  const name = getIdentityConfig()?.accessCookie;
  const token = name && (await cookies()).get(name)?.value;
  const origin = process.env.API_ORIGIN ?? LOCAL_API_ORIGIN;
  return fetch(`${origin}/api${path}`, {
    cache: 'no-store',
    headers: token ? { cookie: `${name}=${token}` } : {},
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
}

/** 없는 링크면 null이다. */
export const findInvite = cache(
  async (token: string): Promise<Invite | null> => {
    const response = await fetchApi(`/invites/${encodeURIComponent(token)}`);
    if (response.status === 404 || response.status === 400) {
      return null;
    }
    if (!response.ok) {
      throw new Error(`초대를 불러오지 못했습니다: ${response.status}`);
    }
    return toInvite(examInviteSchema.parse(await response.json()));
  },
);

function toInvite({ finishedAt, ...invite }: ExamInvite): Invite {
  return {
    ...invite,
    finishedOn: finishedAt && toKoreanDate(new Date(finishedAt)),
  };
}

/** YYYY-MM-DD */
function toKoreanDate(date: Date): string {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' }).format(
    date,
  );
}

export interface Company {
  /** 속한 기업이 없으면 null이다. */
  readonly name: string | null;
  readonly exams: readonly CompanyExam[];
  /** 한국 날짜. YYYY-MM-DD */
  readonly today: string;
}

/** 로그인한 담당자의 기업. requireLogin으로 로그인을 확인한 다음 부른다. */
export const findCompany = cache(async (): Promise<Company> => {
  const response = await fetchApi('/company/exams');
  if (!response.ok) {
    throw new Error(`시험을 불러오지 못했습니다: ${response.status}`);
  }
  const { organizations, exams, today } = companyExamsSchema.parse(
    await response.json(),
  );
  return {
    name: organizations.map(({ name }) => name).join(', ') || null,
    exams: exams.map((exam) => toCompanyExam(exam, today)),
    today,
  };
});

/** 다른 기업의 시험이거나 없는 시험이면 undefined다. */
export async function findCompanyExam(
  examId: string,
): Promise<CompanyExam | undefined> {
  return (await findCompany()).exams.find(({ id }) => id === examId);
}

const weightsSchema = z.record(z.enum(SKILLS), z.number());

function toCompanyExam(exam: CompanyExamRecord, today: string): CompanyExam {
  return {
    ...exam,
    // YYYY-MM-DD는 글자 순서가 날짜 순서와 같다.
    state: today > exam.endsOn ? 'closed' : 'open',
    weights: weightsSchema.parse(exam.weights),
  };
}
