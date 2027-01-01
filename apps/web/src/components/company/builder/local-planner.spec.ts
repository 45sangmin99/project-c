import {
  SKILLS,
  publishedAssessmentSchema,
  type Assessment,
} from '@project-c/contracts';
import { describe, expect, it } from 'vitest';
import { blankAssessment } from '../assessment/examples';
import { toTrialExam } from '../assessment/trial-exam';
import {
  allocatePoints,
  prepareDraft,
  proposeProblems,
  refineProblem,
  revisePlan,
  suggestAssessment,
} from './local-planner';
import { checkPlan, parseApplicants } from './plan-validation';

const EMPTY = blankAssessment('test', new Date('2026-12-29T10:00:00+09:00'));
const DRAFT: Assessment = {
  ...EMPTY,
  jobRole: '퍼포먼스 마케터',
  idealCandidate: '원본을 확인하고 변경 근거를 설명하는 사람',
};
const PROPOSAL = suggestAssessment(DRAFT);

describe('인재상 기반 평가 설계', () => {
  it('직무와 기대 행동을 반영하고 제안을 재현할 수 있다', () => {
    const other = suggestAssessment({
      ...DRAFT,
      idealCandidate: '제한된 시간에 우선순위를 정하는 사람',
    });
    expect(suggestAssessment(DRAFT)).toEqual(PROPOSAL);
    expect(PROPOSAL.focusSkills).toEqual(['검증', '소통']);
    expect(other.focusSkills).toEqual(['설계', '리소스 활용']);
    expect(other.problems[0].scenario).not.toEqual(
      PROPOSAL.problems[0].scenario,
    );
    expect(other.problems[0].resources).not.toEqual(
      PROPOSAL.problems[0].resources,
    );
    expect(PROPOSAL.problems[0].resources[0].content.split('\n')).toHaveLength(
      129,
    );
    expect(PROPOSAL.problems[0].hiddenConditions[0]).toContain('120건');
  });

  it.each(['백엔드 개발자', '디자이너', '영업팀', '마케터', '회계 담당자'])(
    '%s 직무에 자료와 채점 조건을 제공한다',
    (jobRole) => {
      const proposal = suggestAssessment({
        ...DRAFT,
        jobRole,
        idealCandidate: '성실',
      });
      const options = proposeProblems(proposal);
      expect(options).toHaveLength(2);
      for (const problem of options) {
        expect(problem.resources.length).toBeGreaterThan(0);
        expect(problem.criteria.map((item) => item.skill)).toEqual(SKILLS);
        expect(problem.checks).toHaveLength(4);
        expect(
          problem.checks?.every((check) => check.alternatives.length > 0),
        ).toBe(true);
      }
    },
  );

  it('여러 문제에서 합계 100점을 유지하고 0점 항목은 제외한다', () => {
    const weights: Assessment['weights'] = {
      설계: 1,
      결과물: 20,
      '리소스 활용': 0,
      이해도: 12,
      검증: 40,
      소통: 27,
    };
    const assessment = revisePlan(
      { ...PROPOSAL, problems: proposeProblems(PROPOSAL) },
      weights,
    );
    const items = assessment.problems.flatMap((problem) => problem.criteria);
    expect(items.filter((item) => item.skill === '리소스 활용')).toHaveLength(
      0,
    );
    expect(
      items
        .filter((item) => item.skill === '설계')
        .map((item) => item.maxPoints),
    ).toEqual([0.5, 0.5]);
    for (const skill of SKILLS) {
      expect(
        items
          .filter((item) => item.skill === skill)
          .reduce((sum, item) => sum + item.maxPoints, 0),
      ).toBe(weights[skill]);
    }
    const published = publishedAssessmentSchema.parse({
      ...assessment,
      applicants: [{ id: '1', name: '정승수' }],
      status: 'open',
      step: 4,
    });
    expect(published.problems).toHaveLength(2);
    const reset = revisePlan(assessment, PROPOSAL.weights);
    expect(reset.problems[0].criteria).toHaveLength(6);
    expect(
      allocatePoints([reset.problems[0]], PROPOSAL.weights)[0].criteria.map(
        (item) => item.maxPoints,
      ),
    ).toEqual(SKILLS.map((skill) => PROPOSAL.weights[skill]));
  });

  it('요청과 필수 기준을 보존하고 복제한 평가에 새 항목 ID를 붙인다', () => {
    const problem = refineProblem(
      PROPOSAL.problems[0],
      '30분 과제로 바꾸고 메일로 주세요.',
    );
    expect(problem.deliverables[0]).toBe('업무 메일');
    expect(problem.estimatedMinutes).toBe(30);
    const clone = prepareDraft({
      ...PROPOSAL,
      id: 'copy',
      version: 2,
      step: 1,
      problems: [problem],
    });
    expect(clone.problems[0].id).toBe(proposeProblems(clone)[0].id);
    expect(clone.problems[0].criteria[0].id).not.toBe(problem.criteria[0].id);
    expect(clone.problems[0].scenario).toBe(problem.scenario);
    const preview = toTrialExam(clone).problems[0];
    expect(preview.requirements).toEqual(
      problem.criteria
        .filter((item) => item.isMandatory)
        .map((item) => item.name),
    );
    expect(preview).not.toHaveProperty('checks');
    expect(preview).not.toHaveProperty('hiddenConditions');
    expect(preview).not.toHaveProperty('criteria');
  });

  it('담당자가 해제한 필수 항목과 변경한 기준은 문제 추가와 재배점 후에도 유지된다', () => {
    const [first, second] = proposeProblems(PROPOSAL);
    const edited = refineProblem(first, '영업팀에 보낼 메일로 작성하세요.');
    edited.criteria = edited.criteria.map((item) =>
      item.skill === '검증'
        ? { ...item, isMandatory: false }
        : item.skill === '소통'
          ? { ...item, minimumPassRate: 75 }
          : item,
    );
    const next = revisePlan(
      { ...PROPOSAL, problems: [edited, second] },
      { ...PROPOSAL.weights, 검증: 40, 소통: 20 },
    );
    expect(
      next.problems[0].criteria.find((item) => item.skill === '검증'),
    ).toMatchObject({ isMandatory: false, maxPoints: 20 });
    expect(
      next.problems[0].criteria.find((item) => item.skill === '소통'),
    ).toMatchObject({ minimumPassRate: 75, maxPoints: 10 });
    expect(next.problems[0].scenario).toContain('영업팀에 보낼 메일');
    expect(next.problems[0].resources.at(-1)?.content).toContain(
      '영업팀에 보낼 메일',
    );
    expect(toTrialExam(next).problems[0].requirements).not.toContain(
      'AI 초안의 오류 확인과 재검증',
    );
  });

  it('공개 문제에 내부 인재상 원문과 숨은 기준을 노출하지 않는다', () => {
    const trial = toTrialExam(PROPOSAL);
    const text = JSON.stringify(trial);
    expect(text).not.toContain(DRAFT.idealCandidate);
    expect(text).not.toContain(PROPOSAL.problems[0].hiddenConditions[0]);
    expect(text).not.toContain(PROPOSAL.problems[0].criteria[0].scoringGuide);
  });

  it('시간과 배점의 불일치를 표시한다', () => {
    const confirmed: Assessment = { ...PROPOSAL, step: 3 };
    expect(checkPlan(confirmed).every((item) => item.passed)).toBe(true);
    expect(
      checkPlan({ ...confirmed, timeLimitMinutes: 20 })
        .filter((item) => !item.passed)
        .map((item) => item.step),
    ).toEqual([4]);
    expect(
      checkPlan({
        ...confirmed,
        weights: { ...confirmed.weights, 검증: 0 },
      }).find((item) => !item.passed)?.step,
    ).toBe(2);
  });

  it('같은 지원자의 ID를 유지하고 중복 항목은 제거한다', () => {
    const previous = [{ id: 'one', name: '홍길동' }];
    const next = parseApplicants(
      '홍길동, 홍길동,\n이예시@example.org',
      previous,
    );
    expect(next).toHaveLength(2);
    expect(next[0]).toEqual(previous[0]);
    expect(next[1].name).toBe('이예시@example.org');
  });
});

describe('같은 공고의 인재상 비교', () => {
  it('결제 업무에서 요구사항 정리와 검증, 빠른 구현이 서로 다른 과제와 기준으로 연결된다', () => {
    const job = {
      ...EMPTY,
      jobRole: '신입 개발자',
      jobDescription: '주문과 결제 처리',
    };
    const plans = [
      '모호한 요구사항을 구체화하는 분',
      '장애 가능성을 찾아 검증하는 분',
      'AI로 빠르게 구현하는 분',
    ].map((idealCandidate) => suggestAssessment({ ...job, idealCandidate }));
    expect(new Set(plans.map((p) => p.problems[0].title)).size).toBe(3);
    expect(
      new Set(
        plans.map(
          (p) =>
            p.problems[0].criteria.find((c) => c.skill === '결과물')
              ?.description,
        ),
      ).size,
    ).toBe(3);
    expect(plans[0].weights.설계).toBeGreaterThan(plans[1].weights.설계);
    expect(plans[1].weights.검증).toBeGreaterThan(plans[2].weights.검증);
    expect(plans[2].weights.결과물).toBeGreaterThan(plans[0].weights.결과물);
  });
});
