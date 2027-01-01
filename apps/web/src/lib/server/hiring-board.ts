import 'server-only';
import { cookies } from 'next/headers';
import { z } from 'zod';
import {
  applicantSearchSchema,
  hiringDataSchema,
  type HiringData,
} from '@project-c/contracts';
import type { Context } from '../../app/(company)/company/hiring/agent-tools';
import { getInviteState } from '../../app/(company)/company/hiring/invite-state';
import { findCompany } from './exams';
import { currentUser } from './identity';
import { getIdentityConfig } from './identity-config';

export interface HiringBoard {
  readonly ctx: Context;
  readonly job: HiringData['jobs'][number];
  readonly manage: boolean;
  readonly read: typeof fetch;
}

const id = z.uuid();

/** 현재 세션의 채용 API 응답으로만 도구의 공고 범위와 변경 권한을 정한다. */
export async function loadHiringBoard(
  org: string,
  jobId: string,
  signal: AbortSignal,
): Promise<HiringBoard | null> {
  signal.throwIfAborted();
  if (!id.safeParse(org).success || !id.safeParse(jobId).success) return null;
  const user = await currentUser();
  const cookie = getIdentityConfig()?.accessCookie;
  if (!user || !cookie) return null;
  const token = (await cookies()).get(cookie)?.value;
  if (!token) return null;

  const origin = process.env.API_ORIGIN ?? 'http://127.0.0.1:4000';
  const root = '/api/company/recruiting/' + org;
  function request(path: string, body?: string, abort?: AbortSignal | null) {
    const headers = new Headers({ cookie: cookie + '=' + token });
    if (body) {
      headers.set('Content-Type', 'application/json');
      headers.set('X-Sphinx-Request', 'hiring');
    }
    return fetch(origin + path, {
      method: body ? 'POST' : 'GET',
      cache: 'no-store',
      redirect: 'error',
      headers,
      body,
      signal: AbortSignal.any([
        signal,
        AbortSignal.timeout(10_000),
        ...(abort ? [abort] : []),
      ]),
    });
  }

  const response = await request(root);
  if ([401, 403, 404].includes(response.status)) return null;
  if (!response.ok) throw new Error('채용 공고를 불러오지 못했습니다.');
  const raw = hiringDataSchema.parse(await response.json());
  const job = raw.jobs.find((j) => j.id === jobId);
  if (!job || !raw.members.some((m) => m.id === user.id)) return null;
  // Same organization membership rule as the recruiting API and board.
  const manage = !job.closed;
  const data =
    process.env.NODE_ENV === 'development' &&
    org === '00000000-0000-4000-8000-000000001000'
      ? (
          await import('../../app/(company)/company/hiring/preview-scores')
        ).previewScores(raw)
      : raw;
  const people = data.people.filter((p) => p.jobId === jobId);
  const ids = new Set(people.map((p) => p.id));
  const names = new Map(
    data.rounds.filter((r) => r.jobId === jobId).map((r) => [r.id, r.title]),
  );
  const entries: Context['entries'] = new Map();
  for (const entry of data.entries) {
    if (ids.has(entry.personId) && names.has(entry.roundId)) {
      entries.set(entry.personId, {
        ...entry,
        examName: names.get(entry.roundId),
      });
    }
  }
  const invites = new Map(data.invites.map((invite) => [invite.id, invite]));
  const exam =
    job.examId && people.some((p) => p.inviteId)
      ? (await findCompany()).exams.find((e) => e.id === job.examId)
      : undefined;
  const applicants = new Map(exam?.applicants.map((a) => [a.id, a]));
  const ctx: Context = {
    people,
    entries,
    stages: job.stages,
    selected: new Set(),
    state(p) {
      const entry = entries.get(p.id);
      if (p.stage === '처우협의') return '처우협의 중';
      if (entry) return p.stage === '면접' ? '면접 대상' : entry.state;
      if (p.stage === 'AI 평가' && !p.inviteId) return '초대 전';
      if (p.stage === '서류' && p.screeningScore != null)
        return '서류 점수 ' + p.screeningScore + '점';
      const invite =
        p.inviteId && (applicants.get(p.inviteId) ?? invites.get(p.inviteId));
      return invite ? getInviteState(invite) : '';
    },
  };

  // 모델이 보낸 호스트, 헤더, HTTP 메서드를 인증 쿠키와 함께 전달하지 않는다.
  const prefix = root + '/jobs/' + jobId + '/applicants/';
  const read: typeof fetch = async (input, init) => {
    if (typeof input !== 'string' || !input.startsWith(prefix))
      return new Response(null, { status: 403 });
    const target = input.slice(prefix.length);
    const method = init?.method ?? 'GET';
    if (
      target === 'search' &&
      method === 'POST' &&
      typeof init?.body === 'string'
    ) {
      const search = applicantSearchSchema.parse(JSON.parse(init.body));
      return request(input, JSON.stringify(search), init.signal);
    }
    if (method === 'GET' && ids.has(target) && init?.body == null) {
      return request(input, undefined, init?.signal);
    }
    return new Response(null, { status: 403 });
  };
  return { ctx, job, manage, read };
}
