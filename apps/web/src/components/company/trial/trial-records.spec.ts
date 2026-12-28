import { attemptSchema, type Attempt } from '@project-c/contracts';
import { expect, test } from 'vitest';
import type { TrialExam } from '../assessment/trial-exam';
import {
  DRAFT,
  REFLECTION,
  askAssistant,
  finishAttempt,
  inspectLines,
  lastDraft,
  remainingSeconds,
  saveDraft,
  submitWork,
  type TrialProblem,
} from './trial-records';

const first: TrialProblem = {
  id: 'review',
  title: '전환 수 검토',
  instructions: '원본 자료를 확인하세요.',
  scenario: '광고 성과를 검토하고 있습니다.',
  resources: [
    {
      name: '원본.csv',
      content: '주문ID,시각\r\nA,10:20\r\nB,10:21\r\nA,10:22\n',
    },
    { name: '의견.txt', content: '회의 결과는 승인입니다.' },
  ],
  deliverables: ['광고 성과 보고서'],
  requirements: ['예산 한도 준수'],
};
const second: TrialProblem = {
  ...first,
  id: 'mail',
  title: '후속 메일',
  requirements: [],
  deliverables: ['보고 메일'],
};
const exam: TrialExam = {
  id: 'ad',
  version: 5,
  title: '실무 과제',
  jobRole: '마케터',
  timeLimitMinutes: 15,
  deadline: '2027-01-01',
  problems: [first, second],
};
const attempt: Attempt = {
  id: 'test',
  assessmentId: exam.id,
  assessmentVersion: exam.version,
  applicantId: 'trial',
  status: 'in-progress',
  startedAt: '2026-12-28T00:00:00.000Z',
  submittedAt: null,
  traces: [],
  results: [],
};

test('회차 시작 시각 기준으로 다시 열어도 시간이 초기화되지 않는다', () => {
  const end = Date.parse(attempt.startedAt) + 900000;
  expect(remainingSeconds(exam, attempt, end - 1001)).toBe(2);
  expect(remainingSeconds(exam, attempt, end)).toBe(0);
  expect(remainingSeconds(exam, attempt, end + 1000)).toBe(0);
});

test('초안 복원은 문제와 제출 단계를 구분하며 마지막 편집만 사용한다', () => {
  const initial = saveDraft(attempt, first, DRAFT, '첫 번째');
  const both = saveDraft(initial, second, DRAFT, '두 번째');
  const restored = attemptSchema.parse(saveDraft(both, first, DRAFT, '수정본'));
  expect(lastDraft(restored.traces, first, DRAFT)).toBe('수정본');
  expect(lastDraft(restored.traces, second, DRAFT)).toBe('두 번째');
  expect(lastDraft(restored.traces, first, REFLECTION)).toBe('');
  expect(saveDraft(restored, first, DRAFT, '수정본')).toBe(restored);
  expect(saveDraft(restored, first, REFLECTION, '성급한 답변')).toBe(restored);
  expect(attempt.traces).toEqual([]);
});

test('시간이 만료되어도 작성 중인 내용과 미작성 문제를 각각 한 번씩 고정한다', () => {
  const timeout = submitWork(
    exam,
    saveDraft(attempt, first, DRAFT, '작성 중'),
    true,
  );
  const frozen = attemptSchema.parse(timeout);
  const submissions = frozen.traces.filter(
    (trace) => trace.type === 'submission',
  );
  expect(
    submissions.map((trace) => [trace.problemId, trace.actor, trace.output]),
  ).toEqual([
    [first.id, 'system', '작성 중'],
    [second.id, 'system', ''],
  ]);
  expect(saveDraft(frozen, first, DRAFT, '추가 편집')).toBe(frozen);
  expect(submitWork(exam, frozen, false)).toBe(frozen);
});

test('확인 질문과 제출한 답안을 연결한 후 채점으로 넘어간다', () => {
  expect(() => finishAttempt(exam, attempt)).toThrow('답안을 먼저');
  const frozen = submitWork(
    exam,
    saveDraft(attempt, first, DRAFT, '제안서'),
    false,
  );
  const reflection = saveDraft(
    frozen,
    first,
    REFLECTION,
    '원본을 대조했습니다.',
  );
  const completed = attemptSchema.parse(finishAttempt(exam, reflection));
  expect(completed.status).toBe('grading');
  expect(completed.submittedAt).not.toBeNull();
  expect(completed.results).toEqual([]);
  const answers = completed.traces.filter((trace) => trace.type === 'answer');
  expect(answers).toHaveLength(2);
  expect(answers[0].input).toContain('예산 한도 준수');
  expect(answers[0].output).toBe('원본을 대조했습니다.');
  expect(answers[1].input).toContain('보고 메일');
  for (const answer of answers) {
    const parent = completed.traces.find(
      (trace) => trace.id === answer.parentId,
    );
    expect(parent?.problemId).toBe(answer.problemId);
    expect(parent?.type).toBe('submission');
  }
  expect(finishAttempt(exam, completed)).toBe(completed);
  expect(saveDraft(completed, first, REFLECTION, '뒤늦은 편집')).toBe(
    completed,
  );
});

test('자료 검사와 모의 응답은 실제 자료를 읽고 AI 발화자를 지원자와 구분한다', () => {
  const [prompt, reply] = askAssistant(first, '주문ID 중복 확인');
  expect(prompt.input).toBe('주문ID 중복 확인');
  expect(prompt.actor).toBe('applicant');
  expect(reply.actor).toBe('ai');
  expect(reply.parentId).toBe(prompt.id);
  expect(reply.output).toContain('고유 값 2개');
  expect(reply.output).toContain('반복 1건');
  expect(askAssistant(first, '회의 결과')[1].output).toContain('승인');
  expect(inspectLines({ name: '자료.txt', content: 'A\nA\n\nB' })).toContain(
    '반복 줄 1개',
  );
});
