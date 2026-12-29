import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  assessmentSchema,
  publishedAssessmentSchema,
} from '@project-c/contracts';
import { blankAssessment } from '../assessment/examples';
import { toTrialExam } from '../assessment/trial-exam';
import {
  prepareDraft,
  remainingOptions,
  revisePlan,
  toggleProblem,
} from './local-planner';
import { requestProposal, reviseProposal } from './request-proposal';

const DRAFT = {
  ...blankAssessment('draft', new Date('2026-12-29T10:00:00+09:00')),
  title: '내부용 평가',
  jobRole: '개발자',
  idealCandidate: '데이터를 대조하고 팀에 설명하는 사람',
  applicants: [{ id: 'private-id', name: '내부 지원자' }],
};
const PROPOSAL = {
  title: '분기 실적 대조',
  scenario:
    '이전 보고서에서 잘못된 값을 발견했습니다.\n담당자에게 알려 주세요.',
  instructions: '원본을 집계해 실무팀에 메일로 전달하세요.',
  resources: [{ name: '원본.csv', content: '항목,수치\nA,23\nB,17' }],
  deliverables: ['메일'],
  estimatedMinutes: 38,
  hiddenConditions: ['비공개 채점용 확인값'],
  checks: ['검사 A', '검사 B', '검사 C', '검사 D'].map((label) => ({
    label,
    alternatives: ['비공개 테스트 값'],
  })),
  focusSkills: ['설계', '소통'],
  requirement: '수정한 합계 제시',
};

afterEach(() => vi.unstubAllGlobals());

function setResponse(body: unknown, status = 200) {
  const mock = vi.fn(async () => Response.json(body, { status }));
  vi.stubGlobal('fetch', mock);
  return mock;
}

describe('명시적 Raon 제안 요청', () => {
  it('취소한 요청으로 직무나 인재상을 보내지 않는다', async () => {
    const post = setResponse({ proposal: PROPOSAL });
    const controller = new AbortController();
    controller.abort();
    await expect(
      requestProposal(DRAFT, controller.signal),
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(post).not.toHaveBeenCalled();
  });
  it('직무와 인재상만 전송하고 채점 항목과 배점을 모델 제안에 맞춘다', async () => {
    const post = setResponse({ proposal: PROPOSAL });
    const signal = new AbortController().signal;
    const plan = await requestProposal(DRAFT, signal);
    expect(post).toHaveBeenCalledExactlyOnceWith('/api/company/model', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal,
      body: JSON.stringify({
        mode: 'proposal',
        jobRole: DRAFT.jobRole,
        idealCandidate: DRAFT.idealCandidate,
      }),
    });
    expect(plan.problems).toHaveLength(1);
    const [problem] = plan.problems;
    expect(problem.source).toBe('model');
    expect(problem.resources).toEqual(PROPOSAL.resources);
    expect(plan.focusSkills).toEqual(PROPOSAL.focusSkills);
    expect(plan.weights.설계).toBe(30);
    expect(plan.expectations.flatMap((item) => item.skills)).toEqual(
      PROPOSAL.focusSkills,
    );
    expect(problem.criteria.find((item) => item.skill === '결과물')?.name).toBe(
      PROPOSAL.requirement,
    );
    expect(
      publishedAssessmentSchema.safeParse({ ...plan, status: 'open' }).success,
    ).toBe(true);
    const trial = toTrialExam(plan);
    expect(trial.problems[0].requirements).toContain(PROPOSAL.requirement);
    expect(JSON.stringify(trial)).not.toMatch(
      /비공개|minimumPassRate|scoringGuide|checks|hiddenConditions|unselectedProblems/,
    );
  });
  it('과제 해제 → 초안 복원 → 새 버전 → 재선택 후에도 AI 원본과 배점을 보존한다', async () => {
    setResponse({ proposal: PROPOSAL });
    const plan = await requestProposal(DRAFT, new AbortController().signal);
    const [additional] = remainingOptions(plan);
    expect(additional.source).toBe('example');
    const both = toggleProblem(plan, additional);
    const excluded = toggleProblem(both, both.problems[0]);
    expect(toTrialExam(excluded).problems).toHaveLength(1);
    expect(JSON.stringify(toTrialExam(excluded))).not.toContain(PROPOSAL.title);
    const saved = assessmentSchema.parse(JSON.parse(JSON.stringify(excluded)));
    const copy = prepareDraft({ ...saved, id: 'copy', version: 2, step: 1 });
    const again = toggleProblem(copy, remainingOptions(copy)[0]);
    expect(again.problems[0].id).not.toEqual(plan.problems[0].id);
    const noFunctional = revisePlan(again, {
      ...plan.weights,
      결과물: 0,
      검증: 20,
    });
    const reset = revisePlan(noFunctional, plan.weights);
    expect(reset.problems[0]).toMatchObject({
      source: 'model',
      scenario: PROPOSAL.scenario,
      instructions: PROPOSAL.instructions,
      resources: PROPOSAL.resources,
      checks: PROPOSAL.checks,
    });
    expect(
      reset.problems[0].criteria.find((item) => item.skill === '결과물')?.name,
    ).toBe(PROPOSAL.requirement);
    expect(
      publishedAssessmentSchema.safeParse({ ...reset, status: 'open' }).success,
    ).toBe(true);
  });
  it('수정은 선택한 문제의 공개 자료만 보내며 원본, 다른 문제와 조정한 배점을 유지한다', async () => {
    const signal = new AbortController().signal;
    const create = setResponse({ proposal: PROPOSAL });
    const plan = await requestProposal(DRAFT, signal, '정산 자료로 출제');
    expect(create).toHaveBeenCalledWith(
      '/api/company/model',
      expect.objectContaining({
        body: expect.stringContaining('"guidance":"정산 자료로 출제"'),
      }),
    );
    expect(plan.timeLimitMinutes).toBe(PROPOSAL.estimatedMinutes);
    const both = toggleProblem(plan, remainingOptions(plan)[0]);
    const original = revisePlan(
      { ...both, timeLimitMinutes: 121 },
      { ...plan.weights, 설계: 26, 검증: 14 },
    );
    const snapshot = structuredClone(original);
    const post = setResponse({
      proposal: {
        ...PROPOSAL,
        estimatedMinutes: 30,
        title: '월별 실적 대조',
        requirement: '수정 후 집계',
        checks: PROPOSAL.checks.map((c) => ({
          ...c,
          label: c.label + ' 수정',
        })),
      },
    });
    const result = await reviseProposal(
      original,
      original.problems[0],
      '월별로 수정',
      signal,
    );
    const body = JSON.stringify(post.mock.calls);
    expect(body).toContain('월별로 수정');
    expect(body).toContain('원본.csv');
    expect(body).not.toMatch(
      /비공개|checks|private-id|내부 지원자|채점용|scoringGuide/,
    );
    expect(original).toEqual(snapshot);
    expect(result.problems[0]).toMatchObject({
      id: original.problems[0].id,
      title: '월별 실적 대조',
      estimatedMinutes: 30,
    });
    expect(result.problems[0].checks?.[0].label).toBe('검사 A 수정');
    expect(result.problems[1]).toEqual(original.problems[1]);
    expect(result.weights).toEqual(original.weights);
    expect(result.timeLimitMinutes).toBe(121);
    expect(
      (await reviseProposal(plan, plan.problems[0], '30분으로 수정', signal))
        .timeLimitMinutes,
    ).toBe(30);
  });
  it('중단되거나 실패한 수정으로 기존 문제를 바꾸지 않는다', async () => {
    setResponse({ proposal: PROPOSAL });
    const signal = new AbortController().signal;
    const plan = await requestProposal(DRAFT, signal);
    const snapshot = structuredClone(plan);
    const post = setResponse({}, 502);
    await expect(
      reviseProposal(plan, plan.problems[0], '수정', AbortSignal.abort()),
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(post).not.toHaveBeenCalled();
    await expect(
      reviseProposal(plan, plan.problems[0], '수정', signal),
    ).rejects.toThrow('Raon');
    expect(plan).toEqual(snapshot);
  });
  it.each([
    [503, {}, '모델이 설정되지'],
    [500, {}, '제안을 받지 못했습니다'],
    [200, { proposal: { ...PROPOSAL, resources: [] } }, '올바르지 않습니다'],
    [200, { proposal: { ...PROPOSAL, checks: [] } }, '올바르지 않습니다'],
    [
      200,
      { proposal: { ...PROPOSAL, title: '가'.repeat(201) } },
      '올바르지 않습니다',
    ],
    [
      200,
      {
        proposal: {
          ...PROPOSAL,
          resources: [...PROPOSAL.resources, ...PROPOSAL.resources],
        },
      },
      '올바르지 않습니다',
    ],
    [
      200,
      {
        proposal: {
          ...PROPOSAL,
          resources: [{ name: '목록', content: '     ' }],
        },
      },
      '올바르지 않습니다',
    ],
    [
      200,
      { proposal: { ...PROPOSAL, focusSkills: ['검증', '검증'] } },
      '올바르지 않습니다',
    ],
  ])(
    '실패 응답 %i을 예시 과제로 대체하지 않는다',
    async (status, body, message) => {
      setResponse(body, status);
      await expect(
        requestProposal(DRAFT, new AbortController().signal),
      ).rejects.toThrow(message);
    },
  );
});
