import { expect, test } from 'vitest';
import type { Attempt } from '@project-c/contracts';
import {
  describeApproach,
  explainSkill,
  getCandidates,
  skillProfile,
  sortCandidates,
  standardCandidates,
} from './candidates';
import { createWorkspace } from './workspace';

const workspace = createWorkspace(new Date('2026-12-29T00:00:00Z'));
const exam = workspace.assessments[0];
const sample = workspace.attempts[0];

test('같은 평가 버전의 마지막 제출을 선택하고 재응시 상태와 구분한다', () => {
  const retake: Attempt = {
    ...sample,
    id: 'retake',
    startedAt: '2026-12-30T08:00:00Z',
    submittedAt: null,
    status: 'in-progress',
    results: [],
    traces: [],
  };
  const previous = {
    ...sample,
    id: 'submitted',
    startedAt: '2026-12-29T08:00:00Z',
    submittedAt: '2026-12-29T09:00:00Z',
  };
  const rows = getCandidates(
    {
      ...workspace,
      attempts: [
        { ...retake, id: 'other', assessmentId: 'other' },
        { ...retake, id: 'v2', assessmentVersion: 2 },
        retake,
        previous,
        ...workspace.attempts,
      ],
    },
    exam,
  );
  expect(rows[0].latest?.id).toBe('retake');
  expect(rows[0].submitted?.id).toBe('submitted');
  expect(rows[0].score?.total.points).toBe(72.5);
  expect(rows[0].score?.skills.검증.percent).toBe(100);
  expect(rows[0].score?.skills.소통.percent).toBe(25);
  expect(rows[2].score).toBeNull();
});

test('판정 보류는 0점으로 그리지 않으며 미응시자를 정렬할 때도 제외하지 않는다', () => {
  const rows = getCandidates(workspace, exam);
  const pending = rows[1].score;
  expect(pending?.total.points).toBeNull();
  if (!pending) {
    throw new Error('보류된 결과가 필요합니다.');
  }
  expect(skillProfile(pending).radar).toBeNull();
  expect(skillProfile(pending).weakness).toEqual([]);
  const ranked = sortCandidates([...rows].reverse(), 'score');
  expect(ranked[0].person.name).toBe('정승수');
  expect(ranked).toHaveLength(exam.applicants.length);
  expect(sortCandidates(rows, 'name')[0].person.name).toBe('김은재');
});

test('강약점과 풀이 방식은 해당 지원자의 확정 점수와 원본에서 가져온다', () => {
  const score = getCandidates(workspace, exam)[0].score;
  if (!score) {
    throw new Error('채점된 결과가 필요합니다.');
  }
  const profile = skillProfile(score);
  expect(profile.radar?.검증).toBe(100);
  expect(profile.strength).toContain('검증');
  expect(profile.weakness).toEqual(['소통']);
  expect(explainSkill(score, '검증')).toContain('128건');
  expect(describeApproach(sample)).toContain('주문 ID');
  expect(
    describeApproach({
      ...sample,
      traces: sample.traces.filter((t) => t.actor === 'ai'),
    }),
  ).toContain('기록이 없습니다');
});

test('같은 점수로 표시되는 공동 강점은 모두 표시하고 동률만 있으면 강약점을 붙이지 않는다', () => {
  const score = getCandidates(workspace, exam)[0].score;
  if (!score) {
    throw new Error('채점된 결과가 필요합니다.');
  }
  const profile = skillProfile({
    ...score,
    skills: {
      ...score.skills,
      검증: { ...score.skills.검증, percent: 99.99999 },
    },
  });
  expect(profile.strength).toEqual(['결과물', '이해도', '검증']);
  expect(profile.weakness).toEqual(['소통']);
  const uniform = {
    ...sample,
    results: sample.results.map((item) => ({ ...item, rate: 75 as const })),
  };
  const tied = getCandidates({ ...workspace, attempts: [uniform] }, exam)[0]
    .score;
  if (!tied) {
    throw new Error('채점된 결과가 필요합니다.');
  }
  expect(skillProfile(tied)).toMatchObject({ strength: [], weakness: [] });
});

test('일부 역량만 채점된 지원자의 강약점은 판정이 끝날 때까지 보류한다', () => {
  const partial: Attempt = {
    ...sample,
    status: 'pending',
    results: sample.results.slice(1),
  };
  const score = getCandidates({ ...workspace, attempts: [partial] }, exam)[0]
    .score;
  if (!score) {
    throw new Error('판정 보류 결과가 필요합니다.');
  }
  expect(score.skills.소통.percent).toBe(25);
  expect(skillProfile(score)).toEqual({
    strength: [],
    weakness: [],
    radar: null,
  });
});

test('기존 시험도 같은 목록의 상태와 열을 사용하며 미채점 결과는 0점으로 만들지 않는다', () => {
  const rows = standardCandidates(
    {
      id: 'test',
      name: '기존 시험',
      state: 'open',
      problemId: '1',
      problemTitle: '합산',
      isProctored: true,
      timeLimitMinutes: 60,
      startsOn: '2026-12-01',
      endsOn: '2027-02-01',
      weights: exam.weights,
      applicants: [
        {
          id: 'a',
          name: '가',
          state: 'completed',
          finishedOn: '2026-12-28',
          usedMinutes: 52,
          inviteToken: 'token-a',
        },
        {
          id: 'b',
          name: '나',
          state: 'in-progress',
          finishedOn: null,
          usedMinutes: null,
          inviteToken: 'token-b',
        },
        {
          id: 'c',
          name: '다',
          state: 'not-started',
          finishedOn: null,
          usedMinutes: null,
          inviteToken: 'token-c',
        },
      ],
    },
    [],
  );
  expect(rows.map((row) => row.stage)).toEqual([
    'pending',
    'in-progress',
    'invited',
  ]);
  expect(rows[0].score).toBeNull();
  expect(rows[0].finishedOn).toBe('2026-12-28');
  expect(rows.map((row) => row.inviteToken)).toEqual([
    undefined,
    undefined,
    'token-c',
  ]);
});

test('동의를 철회한 지원자는 전에 무엇을 했든 철회로 표시하고 응시 링크를 주지 않는다', () => {
  const [first, second] = exam.applicants;
  const rows = getCandidates({ ...workspace, attempts: [] }, exam, [first.id]);
  expect(rows[0].stage).toBe('withdrawn');
  expect(rows.find(({ person }) => person.id === second.id)?.stage).toBe(
    'invited',
  );

  const applicant = {
    name: '가',
    finishedOn: null,
    usedMinutes: null,
    inviteToken: 'token',
    hasWithdrawn: true,
  };
  const standard = standardCandidates(
    {
      id: 'test',
      name: '기존 시험',
      state: 'open',
      problemId: '1',
      problemTitle: '합산',
      isProctored: true,
      timeLimitMinutes: 60,
      startsOn: '2026-12-01',
      endsOn: '2027-02-01',
      weights: exam.weights,
      applicants: [
        { ...applicant, id: 'a', state: 'not-started' },
        { ...applicant, id: 'b', state: 'completed' },
      ],
    },
    [],
  );
  expect(
    standard.map(({ stage, inviteToken }) => ({ stage, inviteToken })),
  ).toEqual([
    { stage: 'withdrawn', inviteToken: undefined },
    { stage: 'withdrawn', inviteToken: undefined },
  ]);
});
