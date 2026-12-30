import type {
  Coach,
  GreetingRequest,
  WrittenGrade,
} from '@project-c/contracts';
import { POSTS } from '@project-c/contracts/hiring-posts';
import { DEFAULT_PROBLEM_TRAITS } from '@project-c/database';
import { expect, test } from 'vitest';
import type { AssistantData } from './assistant-tools.js';
import { chooseGreeting, findSituation } from './greeting.js';
import type { Practice } from './practice-library.js';

/** 공개한 문제의 회사와 직무. 바로 시작할 수 있는 문제는 무신사뿐이다. */
const PROBLEMS: Readonly<Record<string, readonly [string, string]>> = {
  musinsa: ['무신사', '백엔드'],
  'toss-scheduling': ['토스', '프로덕트 디자이너'],
  'wishket-unicommerce': ['위시켓 AIDP', 'AI 에이전트 설계'],
  'artinus-ocr': ['아티너스', '모바일 프런트엔드'],
  'postmath-meetup': ['Post-Math', '백엔드'],
  'officeagent-migration': ['로보코 · OfficeAgent', 'DevOps · AIOps'],
};
const practices = Object.entries(PROBLEMS).map(
  ([id, [client, job]]): Practice => ({
    id,
    title: id,
    client,
    job,
    request: '만드세요.',
    audience: '개발자용',
    keywords: [],
    timeLimitMinutes: null,
    text: '',
    traits: DEFAULT_PROBLEM_TRAITS.get(id),
    workspace: id === 'musinsa' ? { versionId: null, minutes: 180 } : null,
  }),
);
const TODAY = '2026-12-31';
const grade: WrittenGrade = {
  scores: { 기술: 80, 의도: 70, 인지: 40 },
  feedback: { 기술: '기술', 의도: '의도', 인지: '인지' },
  summary: '요약',
  next: '다음',
};
const newcomer: AssistantData = {
  practices,
  posts: POSTS,
  today: TODAY,
  progress: {},
  active: null,
  submitted: [],
  graded: [],
};
/** days일 전에 제출한 회원 */
function submitted(
  problemId: string,
  days: number,
  isGraded = true,
): AssistantData {
  return {
    ...newcomer,
    progress: { [problemId]: 'submitted' },
    submitted: [
      {
        problemId,
        submittedAt: new Date(Date.parse(TODAY) - days * 86_400_000),
        grade: isGraded ? grade : null,
      },
    ],
    graded: isGraded ? [{ attemptId: 'a', problemId, grade }] : [],
  };
}
const on = (today: string): AssistantData => ({ ...newcomer, today });
const greet = (
  data: AssistantData,
  goal: GreetingRequest['goal'] = null,
  excluded: string[] = [],
  coach: Coach | null = null,
) => chooseGreeting(data, findSituation(data, { goal, excluded }), coach);

const working: AssistantData = {
  ...submitted('toss-scheduling', 1),
  active: { attemptId: 'run', problemId: 'postmath-meetup' },
};
const everything: AssistantData = {
  ...newcomer,
  progress: Object.fromEntries(practices.map(({ id }) => [id, 'completed'])),
};

test.each<
  [
    string,
    AssistantData,
    GreetingRequest['goal'],
    string[],
    string,
    string | null,
  ]
>([
  ['처음 온 회원', newcomer, null, [], 'ask', null],
  [
    '풀던 문제가 새 평가보다 먼저',
    working,
    null,
    [],
    'resume',
    'postmath-meetup',
  ],
  [
    '풀던 문제가 목표보다 먼저',
    working,
    { company: '토스' },
    [],
    'resume',
    'postmath-meetup',
  ],
  [
    '질문에 답하지 않은 제출',
    submitted('musinsa', 1, false),
    { role: '모바일' },
    [],
    'answer',
    'musinsa',
  ],
  [
    '오래된 미답변은 알리지 않음',
    submitted('musinsa', 9, false),
    { role: '모바일' },
    [],
    'goal',
    'artinus-ocr',
  ],
  [
    '미답변을 넘기면 다음 상황',
    submitted('musinsa', 1, false),
    { role: '모바일' },
    ['musinsa'],
    'goal',
    'artinus-ocr',
  ],
  [
    '새 평가는 목표보다 먼저',
    submitted('postmath-meetup', 1),
    { company: '토스' },
    [],
    'review',
    'musinsa',
  ],
  [
    '새 평가에서 다른 문제',
    submitted('postmath-meetup', 1),
    null,
    ['musinsa'],
    'review',
    'toss-scheduling',
  ],
  [
    '오래된 평가보다 목표가 먼저',
    submitted('postmath-meetup', 10),
    { company: '토스' },
    [],
    'goal',
    'toss-scheduling',
  ],
  [
    '목표가 없으면 오래된 평가',
    submitted('postmath-meetup', 10),
    null,
    [],
    'review',
    'musinsa',
  ],
  [
    '곧 접수를 시작하는 공고',
    newcomer,
    { company: '무신사', role: '백엔드' },
    [],
    'deadline',
    'musinsa',
  ],
  [
    '곧 마감하는 공고',
    on('2027-01-06'),
    { company: '무신사' },
    [],
    'deadline',
    'musinsa',
  ],
  [
    '마감일 당일',
    on('2027-01-15'),
    { company: '무신사' },
    [],
    'deadline',
    'musinsa',
  ],
  [
    '마감이 지난 공고',
    on('2027-01-16'),
    { company: '무신사' },
    [],
    'goal',
    'musinsa',
  ],
  [
    '접수가 아직 먼 공고',
    on('2026-12-20'),
    { company: '무신사' },
    [],
    'goal',
    'musinsa',
  ],
  [
    '회사와 직무가 모두 맞음',
    newcomer,
    { company: '토스', role: '프로덕트 디자이너' },
    [],
    'goal',
    'toss-scheduling',
  ],
  [
    '회사만 맞음',
    newcomer,
    { company: '토스', role: '백엔드' },
    [],
    'goal',
    'toss-scheduling',
  ],
  [
    '직무만 맞음',
    newcomer,
    { company: '카카오', role: '모바일' },
    [],
    'goal',
    'artinus-ocr',
  ],
  [
    '직무를 다르게 부름',
    newcomer,
    { role: '안드로이드 개발자' },
    [],
    'goal',
    'artinus-ocr',
  ],
  [
    '바로 시작할 수 있는 문제가 먼저',
    newcomer,
    { role: '백엔드 개발자' },
    [],
    'goal',
    'musinsa',
  ],
  [
    '같은 직무의 다른 문제',
    newcomer,
    { role: '백엔드' },
    ['musinsa'],
    'goal',
    'postmath-meetup',
  ],
  [
    '푼 문제는 건너뜀',
    submitted('musinsa', 10),
    { role: '백엔드' },
    [],
    'goal',
    'postmath-meetup',
  ],
  ['목표에 맞는 문제가 없음', newcomer, { role: '회계' }, [], 'ask', null],
  [
    '더 권할 문제가 없음',
    newcomer,
    { role: '모바일' },
    ['artinus-ocr'],
    'none',
    null,
  ],
  [
    '공고에 연결된 문제',
    newcomer,
    { company: '업스테이지' },
    [],
    'goal',
    'wishket-unicommerce',
  ],
  ['모두 푼 회원', everything, { role: '백엔드' }, [], 'ask', null],
])('%s', (_name, data, goal, excluded, kind, problemId) => {
  const reply = greet(data, goal, excluded);
  expect([reply.kind, reply.problem?.id ?? null]).toEqual([kind, problemId]);
});

test('바로 시작할 수 있으면 시작 카드를, 아니면 문제 화면을 준다', () => {
  const ready = greet(newcomer, { role: '백엔드' });
  expect(ready.start?.href).toBe('/problems/musinsa/solve');
  expect(ready.link).toBeNull();

  const readOnly = greet(newcomer, { role: '모바일' });
  expect(readOnly.start).toBeNull();
  expect(readOnly.link?.href).toBe('/problems/artinus-ocr');
});

test('풀던 문제는 그 연습의 번호로만 열고 다른 문제를 권하지 않는다', () => {
  const reply = greet(working);
  expect(reply.link?.href).toBe('/problems/postmath-meetup/solve?attempt=run');
  expect(reply.canChange).toBe(false);
});

test('공고까지 남은 날을 센다', () => {
  const goal = { company: '무신사' };
  expect(greet(newcomer, goal).text).toContain('4일 뒤에 접수를 시작해요');
  expect(greet(on('2027-01-06'), goal).text).toContain('9일 뒤에 마감돼요');
  expect(greet(on('2027-01-15'), goal).text).toContain('오늘 마감돼요');
});

test('목표와 다르게 고르면 그렇다고 말한다', () => {
  expect(greet(newcomer, { company: '카카오', role: '모바일' }).text).toContain(
    '새로 풀 카카오 문제가 없어서',
  );
  expect(greet(newcomer, { company: '토스', role: '백엔드' }).text).toContain(
    '백엔드 직무와는 다를 수 있어요',
  );
});

test('평가를 보고 권할 때는 내 홈의 코치와 같은 문제를 고른다', () => {
  const coach: Coach = {
    goal: '목표',
    axis: '인지',
    fact: '마지막 평가에서 인지가 40점으로 가장 낮았어요.',
    problem: {
      id: 'artinus-ocr',
      title: 'artinus-ocr',
      client: '아티너스',
      job: '모바일 프런트엔드',
      reason: '코치가 고른 이유',
    },
    action: { label: '이 문제로 연습하기', href: '/problems/artinus-ocr' },
    isWaiting: false,
    last: null,
    achievedCount: 0,
  };
  const reply = greet(submitted('postmath-meetup', 1), null, [], coach);
  expect(reply.problem).toMatchObject({
    id: 'artinus-ocr',
    reason: '코치가 고른 이유',
  });
  expect(reply.text).toContain(coach.fact);
});

test('직무는 풀지 않은 문제가 있는 것만 고르게 한다', () => {
  expect(greet(newcomer).jobs).toEqual([
    '백엔드',
    '디자인',
    'AI 설계',
    '모바일',
    '인프라',
  ]);
  expect(greet(everything)).toMatchObject({
    jobs: [],
    text: expect.stringContaining('모두 풀어 봤어요'),
  });
});
