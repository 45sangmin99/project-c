import { expect, test } from 'vitest';
import type { ChooseTools } from './model-tools.js';
import {
  findWeakAxis,
  listCoachCandidates,
  planPractice,
  reviewGoal,
} from './practice-coach.js';
import type { GradedPractice, Practice } from './practice-library.js';

function practice(id: string, job = '백엔드'): Practice {
  return {
    id,
    title: `문제 ${id}`,
    client: '가 회사',
    job,
    request: '만드세요.',
    audience: '개발자용',
    keywords: [],
    timeLimitMinutes: null,
    text: '',
    workspace: { versionId: null, minutes: 60 },
  };
}

function graded(
  기술: number,
  의도: number,
  인지: number,
  summary = '실패했을 때의 처리는 빠졌어요.',
): GradedPractice {
  return {
    attemptId: `${기술}-${의도}-${인지}`,
    problemId: 'course',
    grade: {
      scores: { 기술, 의도, 인지 },
      feedback: { 기술: '기술 조언', 의도: '의도 조언', 인지: '인지 조언' },
      summary,
      next: '다음',
    },
  };
}

test('가장 낮은 역량은 최근 세 번의 점수로 정하고 센 만큼만 말한다', () => {
  expect(findWeakAxis([graded(80, 70, 46)])).toEqual({
    axis: '인지',
    fact: '마지막 평가에서 인지가 46점으로 가장 낮았어요.',
  });
  expect(
    findWeakAxis([
      graded(1, 90, 90),
      graded(80, 70, 40),
      graded(80, 50, 60),
      graded(80, 70, 50),
    ]),
  ).toEqual({
    axis: '인지',
    fact: '최근 평가 3번 가운데 2번 인지가 가장 낮았어요.',
  });
});

const data = {
  practices: [
    practice('course'),
    practice('design', '디자이너'),
    practice('meetup'),
    practice('done'),
  ],
  progress: { course: 'submitted', done: 'submitted' },
  graded: [graded(80, 70, 40)],
} as const;

test('같은 직무의 안 푼 문제를 먼저 두고, 마지막 문제를 다시 푸는 것도 넣는다', () => {
  expect(listCoachCandidates(data).map(({ id }) => id)).toEqual([
    'meetup',
    'design',
    'course',
  ]);
});

test('바로 시작할 수 있는 문제가 있으면 그것만 권한다', () => {
  const only = (...ids: string[]) =>
    listCoachCandidates({
      ...data,
      practices: data.practices.map((item) => ({
        ...item,
        workspace: ids.includes(item.id) ? item.workspace : null,
      })),
    }).map(({ id }) => id);

  // 마지막에 푼 문제만 시작할 수 있으면 다시 풀기를 권한다.
  expect(only('course')).toEqual(['course']);
  expect(only('design')).toEqual(['design']);
  expect(only()).toEqual(['meetup', 'design', 'course']);
});

const answer =
  (name: string, input: object): ChooseTools =>
  async () => [
    {
      id: '1',
      type: 'function',
      function: { name, arguments: JSON.stringify(input) },
    },
  ];
const plan = (changes: object = {}) =>
  planPractice(
    data,
    '인지',
    answer('set_goal', {
      goal: '실패하는 상황 하나를 골라 설명하기',
      problemId: 'meetup',
      ...changes,
    }),
  );

test('점수를 약속하거나, 목록에 없는 문제나 뭉뚱그린 목표를 쓰면 받아들이지 않는다', async () => {
  expect(await plan()).toMatchObject({ problemId: 'meetup' });
  await expect(plan({ goal: '이것만 하고 점수 올리기' })).rejects.toThrow(
    '점수나 결과',
  );
  await expect(plan({ problemId: 'done' })).rejects.toThrow();
  await expect(plan({ goal: '이유 적기' })).rejects.toThrow();
});

test('목표를 확인할 때는 목표와 평가의 요약만 보낸다', async () => {
  let sent = '';
  const isAchieved = await reviewGoal(
    '실패 상황 설명하기',
    data.graded[0],
    async (messages, tools) => {
      sent = JSON.stringify(messages);
      return answer('review_goal', { action: '설명하기', isAchieved: true })(
        messages,
        tools,
      );
    },
  );

  expect(isAchieved).toBe(true);
  expect(sent).toContain('실패했을 때의 처리는 빠졌어요.');
  expect(sent).not.toMatch(/조언|문제 course/);
});
