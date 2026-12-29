import { randomUUID } from 'node:crypto';
import type { Assessment } from '@project-c/contracts';

/** 바로 발행할 수 있는 평가 */
export function createPlan(): Assessment {
  return {
    id: randomUUID(),
    jobRole: '마케터',
    title: '실무 평가',
    version: 1,
    updatedAt: new Date().toISOString(),
    status: 'open',
    step: 4,
    idealCandidate: '정확한 수치',
    expectations: [
      { id: 'e', description: '검토', reasoning: '근거', skills: ['결과물'] },
    ],
    focusSkills: ['결과물'],
    weights: {
      설계: 0,
      결과물: 100,
      검증: 0,
      소통: 0,
      이해도: 0,
      '리소스 활용': 0,
    },
    deadline: '2099-01-01',
    timeLimitMinutes: 50,
    applicants: [{ id: randomUUID(), name: '테스터' }],
    problems: [
      {
        id: 'p',
        title: '검산',
        scenario: '성과',
        instructions: '계산',
        hiddenConditions: ['비공개 조건'],
        deliverables: ['결과'],
        resources: [{ name: '원본', content: '1+1' }],
        estimatedMinutes: 30,
        checks: ['2건', '검색', '소셜', '보고'].map((label) => ({
          label,
          alternatives: [label],
        })),
        criteria: [
          {
            id: 'c',
            skill: '결과물',
            name: '검산',
            axis: '기술',
            gate: 'functional',
            maxPoints: 100,
            minimumPassRate: 100,
            isMandatory: true,
            description: '정답',
            expectationIds: ['e'],
            scoringGuide: '채점 기준',
          },
        ],
      },
    ],
  };
}
