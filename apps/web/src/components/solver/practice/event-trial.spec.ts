import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, test, vi } from 'vitest';
import {
  workspaceConsentVersion,
  workspaceStatus,
  type TrialInfo,
  type WorkspaceStatus,
} from '@project-c/contracts';
import { api, attemptPath, TrialAccessDenied } from './api';
import {
  canStartTrial,
  loadTrial,
  startTrial,
  trialHref,
  trialLabel,
  trialWarning,
} from './event-trial';
import { isFreePractice, isNewWorkspacePractice } from './practice-surface';
import { TrialRecord } from './trial-record';
import { TrialIdleWarning } from '../ade/trial-activity';
import { WrittenForm } from './submission-analysis';

vi.mock('@/app/(site)/home/mascot', () => ({ Mascot: () => null }));
vi.mock('@/lib/class-names', () => import('../../../lib/class-names'));
afterEach(() => vi.unstubAllGlobals());

const id = 'd5281c77-6b78-48a7-8300-f74bd9a43e1f';
const version = '35bd6e84-35c0-48fa-92c4-fe7330b08708';
const problem = 'wishket';
const trial = {
  idleAt: '2027-01-01T10:15:00.000Z',
  expiresAt: null,
  retentionHours: 24,
  reviewed: false,
  analysisPending: false,
  analysisError: null,
};
const attempt: WorkspaceStatus = {
  attemptId: id,
  problemId: problem,
  problemVersionId: version,
  trial,
  state: 'RUNNING',
  loginReady: true,
  prepareUntil: null,
  extended: false,
  deadlineAt: '2027-01-01T12:00:00.000Z',
  pausedAt: null,
  faultAt: null,
  serverTime: '2027-01-01T10:00:00.000Z',
  provider: 'pi',
  model: 'raon-1-mini',
  submissionId: null,
  fallbackAt: null,
  logsIncomplete: false,
  notice: null,
  submissionLimit: 5000,
  generation: 1,
};
const info: TrialInfo = {
  available: true,
  problemVersionId: version,
  activeProblemId: null,
  durationSeconds: 7200,
  retentionHours: 24,
  attempts: [],
};

test('허용한 현재 판에서만 시작하고 다른 문제를 푸는 동안은 신규 시작을 막는다', () => {
  expect(canStartTrial(info, version)).toBe(true);
  expect(canStartTrial(info, id)).toBe(false);
  expect(canStartTrial({ ...info, problemVersionId: null })).toBe(false);
  expect(canStartTrial({ ...info, available: false })).toBe(false);
  expect(canStartTrial({ ...info, activeProblemId: 'another' })).toBe(false);
});

test('행사 종료 뒤에도 저장본과 답안, 분석 중, 결과를 회차별로 구별한다', () => {
  const saved: WorkspaceStatus = {
    ...attempt,
    state: 'AWAY',
    trial: { ...trial, expiresAt: '2027-01-02T10:15:00.000Z' },
  };
  const record = renderToStaticMarkup(
    createElement(TrialRecord, { attempt: saved }),
  );
  expect(record).toContain('저장');
  expect(record).toContain('이어 풀기 기한');
  expect(record).toContain(new Date(saved.deadlineAt!).toLocaleString('ko-KR'));
  expect(record).not.toContain(
    new Date(saved.trial!.expiresAt!).toLocaleString('ko-KR'),
  );
  expect(record).toContain('체험 기록 삭제');
  expect(trialLabel(saved)).toBe('이어서 풀기');
  expect(trialLabel({ state: 'SUBMITTED', trial })).toBe('답안 작성하기');
  expect(
    trialLabel({
      state: 'SUBMITTED',
      trial: { ...trial, analysisPending: true },
    }),
  ).toBe('분석 진행 상황 보기');
  expect(
    trialLabel({ state: 'SUBMITTED', trial: { ...trial, reviewed: true } }),
  ).toBe('분석 결과 보기');
  expect(trialHref(problem, id)).toBe(`/problems/wishket/solve?trial=${id}`);
  expect(trialHref(problem, id, 'review')).toBe(
    `/problems/wishket/review?trial=${id}`,
  );
  expect(isFreePractice({ trial: id })).toBe(false);
  expect(isNewWorkspacePractice({ trial: id, workspace: '1' })).toBe(false);
});

test('서버 기준 무활동 10분에만 경고하고 재개되면 숨긴다', () => {
  const warning = (now: number) =>
    renderToStaticMarkup(
      createElement(TrialIdleWarning, { attempt, now, adopt: vi.fn() }),
    );
  const threshold = Date.parse('2027-01-01T10:10:00.000Z');
  expect(warning(threshold - 1)).toBe('');
  expect(warning(threshold)).toContain('계속하기');
  expect(warning(threshold)).toContain('05:00');
  expect(trialWarning(null, threshold)).toBeNull();
  expect(trialWarning('2027-01-01T10:25:00.000Z', threshold)).toBeNull();
});

test('브라우저 소유권을 받은 다음에만 학습 동의 없이 같은 발급 키로 요청한다', async () => {
  vi.stubGlobal('navigator', {});
  const ready = Promise.withResolvers<Response>();
  const send = vi
    .fn<typeof fetch>()
    .mockReturnValueOnce(ready.promise)
    .mockResolvedValueOnce(Response.json(attempt));
  vi.stubGlobal('fetch', send);
  const start = startTrial(problem, version, 'start-once');
  expect(send.mock.calls.map(([url]) => url)).toEqual([
    '/api/v1/attempts/trial/session',
  ]);
  ready.resolve(Response.json({ ready: true }));
  expect((await start).attemptId).toBe(id);
  const [url, request] = send.mock.calls[1];
  expect(url).toBe('/api/v1/attempts/trial');
  expect(JSON.parse(String(request?.body))).toEqual({
    problemId: problem,
    problemVersionId: version,
    consent: {
      required: true,
      training: false,
      version: workspaceConsentVersion,
    },
  });
  expect(new Headers(request?.headers).get('Idempotency-Key')).toBe(
    'start-once',
  );
  for (const [, init] of send.mock.calls) {
    expect(new Headers(init?.headers).get('X-Sphinx-Trial')).toBe('1');
    expect(init).toMatchObject({
      method: 'POST',
      cache: 'no-store',
      credentials: 'same-origin',
    });
  }
});

test('체험 쿠키나 일치하는 기록이 없을 때 회원 최신 응시로 대체하지 않는다', async () => {
  const send = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(new Response(null, { status: 403 }))
    .mockResolvedValueOnce(Response.json({ ...attempt, trial: undefined }))
    .mockResolvedValueOnce(Response.json({ ...attempt, problemId: 'other' }));
  vi.stubGlobal('fetch', send);
  for (let i = 0; i < 3; i++)
    await expect(loadTrial(problem, id)).rejects.toBeInstanceOf(
      TrialAccessDenied,
    );
  expect(send.mock.calls.map(([url]) => url)).toEqual(
    Array(3).fill(`/api/v1/attempts/trial/${id}`),
  );
});

test('회원 재개와 체험 재개는 서로 다른 주소와 요청 헤더를 사용한다', async () => {
  const send = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json({ ...attempt, trial: undefined }))
    .mockResolvedValueOnce(Response.json(attempt));
  vi.stubGlobal('fetch', send);
  for (const guest of [false, true])
    await api(attemptPath(id, guest) + '/resume', workspaceStatus, {});
  expect(
    send.mock.calls.map(([url, init]) => [
      url,
      new Headers(init?.headers).get('X-Sphinx-Trial'),
    ]),
  ).toEqual([
    [`/api/v1/attempts/${id}/resume`, null],
    [`/api/v1/attempts/trial/${id}/resume`, '1'],
  ]);
});

test('분석 실패 후 다시 열어도 서버에 접수된 답안으로 재시도한다', () => {
  const html = renderToStaticMarkup(
    createElement(WrittenForm, {
      initial: { answer: '저장한 구현 설명' },
      onSubmit: vi.fn(),
    }),
  );
  expect(html).toContain('저장한 구현 설명');
  expect(html).not.toContain('disabled');
});
