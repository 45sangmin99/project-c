import { expect, test } from 'vitest';
import type { AssistantData } from './assistant-tools.js';
import type { ChooseTools } from './model-tools.js';
import type { Practice } from './practice-library.js';
import { chooseSuggestion, listCandidates } from './suggest-next.js';

function practice(id: string, job: string): Practice {
  return {
    id,
    title: `문제 ${id}`,
    client: '가 회사',
    job,
    request: '만드세요.',
    audience: '개발자용',
    keywords: [],
    timeLimitMinutes: 180,
    text: '',
    workspace: null,
  };
}

function post(
  practiceId: string,
  deadline: string,
): AssistantData['posts'][number] {
  return {
    company: '나 회사',
    brand: 'NA',
    logo: '',
    color: '',
    title: '개발자',
    role: '개발',
    stage: '과제',
    detail: '',
    url: `https://jobs.example.test/${practiceId}`,
    deadline,
    banner: {
      title: '',
      subtitle: '',
      label: '',
      schedule: '',
      poster: '',
      practiceId,
      theme: 'musinsa',
    },
  };
}

const data: AssistantData = {
  today: '2026-12-30',
  progress: {},
  active: null,
  submitted: [],
  graded: [],
  practices: [
    practice('api', '백엔드'),
    practice('queue', '백엔드'),
    practice('old', '백엔드'),
    practice('screen', '프로덕트 디자이너'),
  ],
  posts: [post('queue', '2027-01-15'), post('old', '2026-12-29')],
};

const ids = (candidates: ReturnType<typeof listCandidates>) =>
  candidates.map(({ practice: { id }, kind }) => `${kind}:${id}`);

test('풀이 기록도 관심 직무도 없으면 권하지 않는다', () => {
  expect(listCandidates(data, null)).toEqual([]);
});

test('관심 직무의 문제만, 마감되지 않은 공고의 문제부터 권한다', () => {
  expect(ids(listCandidates(data, '백엔드'))).toEqual([
    'job:queue',
    'new:api',
    'new:old',
  ]);
  expect(ids(listCandidates(data, '디자인'))).toEqual(['new:screen']);
});

test('풀던 문제가 있으면 그것만 권하고, 제출한 문제는 권하지 않는다', () => {
  expect(
    ids(listCandidates({ ...data, progress: { api: 'paused' } }, '디자인')),
  ).toEqual(['resume:api']);
  expect(
    ids(listCandidates({ ...data, progress: { queue: 'submitted' } }, null)),
  ).toEqual(['new:api', 'new:old', 'new:screen']);
});

const answer =
  (id: string, reason: string): ChooseTools =>
  async () => [
    {
      id: '1',
      type: 'function',
      function: { name: 'suggest', arguments: JSON.stringify({ id, reason }) },
    },
  ];

test('후보 밖의 문제나 근거에 없는 날짜를 쓰면 받아들이지 않는다', async () => {
  const choose = (id: string, reason: string) =>
    chooseSuggestion(
      listCandidates(data, '백엔드'),
      data.today,
      answer(id, reason),
    );

  expect(await choose('queue', '접수가 15일에 끝나요.')).toMatchObject({
    problemId: 'queue',
    kind: 'job',
    href: '/problems/queue',
  });
  await expect(choose('screen', '좋아요.')).rejects.toThrow();
  await expect(choose('queue', '접수가 23일에 끝나요.')).rejects.toThrow(
    '근거에 없는 숫자',
  );
});

test('풀던 문제는 모델을 부르지 않고, 진행 중인 연습만 풀이 화면으로 연다', async () => {
  const suggest = (active: AssistantData['active']) =>
    chooseSuggestion(
      listCandidates(
        { ...data, active, progress: { api: 'paused', queue: 'in-progress' } },
        null,
      ),
      data.today,
      () => Promise.reject(new Error('부르면 안 된다')),
    );

  expect(
    await suggest({ attemptId: 'attempt-1', problemId: 'queue' }),
  ).toMatchObject({
    kind: 'resume',
    href: '/problems/queue/solve?attempt=attempt-1',
  });
  // 번호 없이 풀이 화면을 열면 새 연습이 만들어지므로 문제 화면으로 보낸다.
  expect((await suggest(null)).href).toBe('/problems/api');
});
