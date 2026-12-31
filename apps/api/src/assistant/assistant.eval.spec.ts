import { readFile } from 'node:fs/promises';
import type { AssistantRequest } from '@project-c/contracts';
import { POSTS } from '@project-c/contracts/hiring-posts';
import {
  matchesPractice,
  practiceReviews,
} from '@project-c/contracts/practice-review';
import type { Database } from '@project-c/database';
import { afterAll, beforeAll, expect, test, vi } from 'vitest';
import {
  EVALUATION_CASES,
  type EvaluationCase,
  expectedProblems,
  isCorrect,
  PROBLEM_TRAITS,
  UNSEEN_CASES,
} from './evaluation.fixture.js';
import {
  type Practice,
  PracticeLibrary,
  type SubmittedPractice,
} from './practice-library.js';
import {
  type ChooseTools,
  createToolChooser,
  readModelConfig,
} from './model-tools.js';
import { runAssistant } from './run-assistant.js';
import {
  answersQuestion,
  FINAL_QUESTION_CASES,
  FREE_PRACTICE_QUESTION_CASES,
  QUESTION_CASES,
  UNSEEN_QUESTION_CASES,
} from './question-evaluation.fixture.js';
import { TAG_CASES } from './tag-evaluation.fixture.js';
import {
  COMPANY_CASES,
  INDIRECT_FIND_CASES,
  TALK_CASES,
  UNSEEN_TALK_CASES,
} from './talk-evaluation.fixture.js';
import {
  PRACTICE_CASES,
  PRACTICE_PROGRESS,
  SITE_CASES,
  SITE_PROGRESS,
  UNSEEN_PRACTICE_CASES,
  UNSEEN_SITE_CASES,
} from './site-evaluation.fixture.js';
import {
  CHAIN_CASES,
  CHAIN_SUBMITTED,
  FOLLOW_UP_CASES,
  SHOWN_BEFORE,
  UNSEEN_CHAIN_CASES,
  UNSEEN_FOLLOW_UP_CASES,
} from './chain-evaluation.fixture.js';
import {
  COACH_CASES,
  type CoachCase,
  UNSEEN_COACH_CASES,
} from './coach-evaluation.fixture.js';
import { planPractice, reviewGoal } from './practice-coach.js';

// 실제 모델을 부르므로 npm test에서는 빼고 npm run evaluate로만 실행한다.
const MODEL = readModelConfig();
const CONCURRENCY = 6;
/** Raon은 1분에 100번까지 받는다. 같은 키를 쓰는 서비스의 몫을 남기려고 60번만 쓴다. */
const CALL_INTERVAL_MS = 1_000;
/** 서비스가 기다리는 시간. 정확도와 따로 세려고 측정은 더 오래 기다린다. */
const SERVICE_LIMIT_MS = 45_000;
const EVALUATION_LIMIT_MS = 180_000;
/** 공고의 마감 상태가 바뀌어도 같은 조건으로 잰다. */
const TODAY = '2026-12-30';
const FILES = new URL('../../../web/public/problems/', import.meta.url);

const SETS = [
  { name: '기본 문장', cases: EVALUATION_CASES },
  { name: '새 문장', cases: UNSEEN_CASES },
  { name: '돌려 말한 문장', cases: INDIRECT_FIND_CASES },
];

const NO_HISTORY = { active: null, submitted: [], graded: [] } as const;
const GRADED: SubmittedPractice = {
  problemId: 'allra-basket',
  submittedAt: new Date('2026-12-29T00:00:00Z'),
  grade: {
    scores: { 기술: 82, 의도: 74, 인지: 51 },
    feedback: { 기술: '기술', 의도: '의도', 인지: '인지' },
    summary: '요약',
    next: '다음',
  },
};

const EARLIER_TALK: AssistantRequest['messages'] = [
  { role: 'user', text: '백엔드 문제 추천해줘' },
  {
    role: 'assistant',
    text: '조건에 맞는 문제를 3개 찾았어요.',
    problemIds: [...SHOWN_BEFORE],
  },
];

let practices: readonly Practice[];

beforeAll(async () => {
  const realFetch = globalThis.fetch;
  vi.stubEnv('PROBLEM_CATALOG_ENABLED', 'false');
  vi.stubEnv('PROBLEM_BASE_URL', 'https://files.example.test/problems/');
  vi.stubGlobal('fetch', async (input: string | URL, init?: RequestInit) => {
    const [, path] = String(input).split(
      'https://files.example.test/problems/',
    );
    return path === undefined
      ? realFetch(input, init)
      : new Response(await readFile(new URL(path, FILES)));
  });
  // 파일만 읽으므로 DB에 연결하지 않는다.
  practices = await new PracticeLibrary({} as Database).list();
});

afterAll(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

function report(
  name: string,
  results: readonly { testCase: EvaluationCase; found: readonly string[] }[],
): number {
  const correct = results.filter(({ testCase, found }) =>
    isCorrect(testCase, found),
  );
  const answerable = results.filter(({ testCase }) => testCase.needs !== null);
  const found = answerable.filter((result) => correct.includes(result));
  console.log(
    `${name}: ${correct.length}/${results.length} (맞는 문제가 있는 요청 ${found.length}/${answerable.length})`,
  );
  return correct.length;
}

let nextCallAt = 0;
/** 호출 간격을 맞추고, 그 때문에 기다린 시간을 돌려준다. */
async function waitForTurn(): Promise<number> {
  const now = Date.now();
  const wait = Math.max(0, nextCallAt - now);
  nextCallAt = now + wait + CALL_INTERVAL_MS;
  await new Promise((resolve) => setTimeout(resolve, wait));
  return wait;
}

function createModel(): ChooseTools {
  if (!MODEL) {
    throw new Error('모델 설정이 없습니다.');
  }
  return createToolChooser(MODEL, AbortSignal.timeout(EVALUATION_LIMIT_MS));
}

function search(query: string): string[] {
  return practices
    .filter((practice) => {
      const review = practiceReviews.get(practice.id);
      return (
        review !== undefined &&
        matchesPractice(query, { ...practice, ...review }, practice.keywords)
      );
    })
    .map(({ id }) => id);
}

test('공개된 문제마다 특징을 적어 두었다', () => {
  expect(practices.map(({ id }) => id).toSorted()).toEqual(
    Object.keys(PROBLEM_TRAITS).toSorted(),
  );
});

test.each(SETS)('지금 검색 · $name', ({ cases }) => {
  for (const field of ['ask', 'keywords'] as const) {
    report(
      field === 'ask' ? '검색 · 문장 그대로' : '검색 · 검색어',
      cases.map((testCase) => ({
        testCase,
        found: search(testCase[field]),
      })),
    );
  }
});

test.skipIf(!MODEL).each(SETS)(
  '에이전트 · $name',
  async ({ cases }) => {
    const queue = [...cases];
    const results: {
      testCase: EvaluationCase;
      found: readonly string[];
      ms: number;
    }[] = [];
    async function work(): Promise<void> {
      for (let testCase = queue.shift(); testCase; testCase = queue.shift()) {
        const startedAt = Date.now();
        const choose = createModel();
        let waited = 0;
        let calls = 0;
        let found: readonly string[];
        let shown: string;
        try {
          const reply = await runAssistant(
            {
              practices,
              ...NO_HISTORY,
              posts: POSTS,
              today: TODAY,
              progress: Object.fromEntries(
                (testCase.completed ?? []).map((id) => [id, 'completed']),
              ),
            },
            {
              messages: [{ role: 'user', text: testCase.ask }],
              posting: testCase.posting,
            },
            async (messages, tools) => {
              waited += await waitForTurn();
              calls++;
              return choose(messages, tools);
            },
          );
          found = reply.problems
            .filter(({ fit }) => fit === 'match')
            .map(({ id }) => id);
          shown = `${found.join(', ') || '없음'} "${reply.text}"`;
        } catch (error) {
          // 실패는 틀린 것으로 센다. 맞는 문제가 없는 요청에서도 정답이 되지 않게 표시한다.
          found = ['실패'];
          shown = error instanceof Error ? error.message : '알 수 없음';
        }
        const ms = Date.now() - startedAt - waited;
        results.push({ testCase, found, ms });
        console.log(
          `${isCorrect(testCase, found) ? '맞음' : '틀림'} ${ms}ms 호출 ${calls} "${testCase.ask}" → ${shown} / 기대 ${expectedProblems(testCase).join(', ') || '없음'}`,
        );
      }
    }
    await Promise.all(Array.from({ length: CONCURRENCY }, work));

    const times = results.map(({ ms }) => ms).toSorted((a, b) => a - b);
    console.log(
      `응답 시간: 중앙값 ${times[Math.floor(times.length / 2)]}ms, 최대 ${times.at(-1)}ms, 45초 안에 끝남 ${times.filter((ms) => ms <= SERVICE_LIMIT_MS).length}/${times.length}`,
    );
    report('에이전트', results);
    report(
      '에이전트 · 45초 안에 답한 것만 성공',
      results.map((result) =>
        result.ms <= SERVICE_LIMIT_MS ? result : { ...result, found: ['실패'] },
      ),
    );
    expect(results).toHaveLength(cases.length);
  },
  1_200_000,
);

/** 여러 요청을 나눠 보내고 맞힌 수를 센다. */
async function measure<T>(
  name: string,
  cases: readonly T[],
  check: (
    testCase: T,
    choose: ChooseTools,
  ) => Promise<{ isRight: boolean; shown: string }>,
): Promise<void> {
  const queue = [...cases];
  const times: number[] = [];
  let right = 0;
  async function work(): Promise<void> {
    for (let testCase = queue.shift(); testCase; testCase = queue.shift()) {
      const startedAt = Date.now();
      const choose = createModel();
      let waited = 0;
      const result = await check(testCase, async (messages, tools) => {
        waited += await waitForTurn();
        return choose(messages, tools);
      }).catch((error: unknown) => ({
        isRight: false,
        shown: error instanceof Error ? error.message : '알 수 없음',
      }));
      const ms = Date.now() - startedAt - waited;
      times.push(ms);
      right += result.isRight ? 1 : 0;
      console.log(
        `${result.isRight ? '맞음' : '틀림'} ${ms}ms ${result.shown}`,
      );
    }
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, work));
  times.sort((a, b) => a - b);
  console.log(
    `${name}: ${right}/${cases.length}, 중앙값 ${times[Math.floor(times.length / 2)]}ms, 최대 ${times.at(-1)}ms`,
  );
  expect(times).toHaveLength(cases.length);
}

/** 배포 서버에는 외부 원문이 없다. 지문 없이 태그로 찾는지 잰다. */
test.skipIf(!MODEL)(
  '지문 없이 찾기',
  () =>
    measure('지문 없이 찾기', TAG_CASES, async ({ ask, allowed }, choose) => {
      const { problems } = await runAssistant(
        {
          ...NO_HISTORY,
          practices: practices.map((practice) => ({ ...practice, text: '' })),
          posts: POSTS,
          today: TODAY,
          progress: {},
        },
        { messages: [{ role: 'user', text: ask }] },
        choose,
      );
      const found = problems
        .filter(({ fit }) => fit === 'match')
        .map(({ id }) => id);
      return {
        isRight:
          found.length > 0 === allowed.length > 0 &&
          found.every((id) => allowed.includes(id)),
        shown: `"${ask}" → ${found.join(', ') || '없음'} / 기대 ${allowed.join(', ') || '없음'}`,
      };
    }),
  1_200_000,
);

test.skipIf(!MODEL).each([
  { name: '화면 안내', cases: SITE_CASES },
  { name: '화면 안내 · 새 문장', cases: UNSEEN_SITE_CASES },
])(
  '$name',
  ({ name, cases }) =>
    measure(name, cases, async (testCase, choose) => {
      const { page, problems, results, text } = await runAssistant(
        {
          practices,
          posts: POSTS,
          today: TODAY,
          progress: SITE_PROGRESS,
          active: { attemptId: 'attempt-1', problemId: 'musinsa' },
          submitted: [GRADED],
          graded: [],
        },
        { messages: [{ role: 'user', text: testCase.ask }] },
        choose,
      );
      const { pages, shouldOpen, problem } = testCase;
      // 결과 카드의 버튼도 결과 화면으로 안내한 것으로 본다.
      const shown = [page, ...results].flatMap((target) =>
        target ? [target.href.split('?')[0]] : [],
      );
      return {
        isRight:
          (pages === null
            ? shown.length === 0
            : pages.some((href) => shown.includes(href))) &&
          (shouldOpen === undefined ||
            (page?.shouldOpen ?? false) === shouldOpen) &&
          (problem === undefined || problems.some(({ id }) => id === problem)),
        shown: `"${testCase.ask}" → ${results.length > 0 ? '결과 카드 ' : ''}${page ? `${page.href}${page.shouldOpen ? ' 바로 엶' : ' 버튼'}` : '화면 없음'} ${problems.map(({ id }) => id).join(', ')} "${text}"`,
      };
    }),
  1_200_000,
);

test.skipIf(!MODEL).each([
  { name: '연습과 결과', cases: PRACTICE_CASES },
  { name: '연습과 결과 · 새 문장', cases: UNSEEN_PRACTICE_CASES },
])(
  '$name',
  ({ name, cases }) =>
    measure(name, cases, async (testCase, choose) => {
      const { start, results, problems, page, text } = await runAssistant(
        {
          practices: practices.map((practice) => ({
            ...practice,
            workspace: { versionId: null, minutes: 180 },
          })),
          posts: POSTS,
          today: TODAY,
          progress: PRACTICE_PROGRESS,
          active: null,
          submitted: [GRADED],
          graded: [],
        },
        { messages: [{ role: 'user', text: testCase.ask }] },
        choose,
      );
      return {
        isRight:
          (start?.problemId ?? null) === testCase.start &&
          (testCase.result
            ? results.some(({ problemId }) => problemId === testCase.result)
            : results.length === 0),
        shown: `"${testCase.ask}" → ${start ? `시작 ${start.problemId}` : results.length > 0 ? `결과 ${results.map(({ problemId }) => problemId).join(', ')}` : (page?.href ?? (problems.map(({ id }) => id).join(', ') || '없음'))} "${text}"`,
      };
    }),
  1_200_000,
);

test.skipIf(!MODEL).each([
  { name: '이어지는 부탁', cases: CHAIN_CASES, isFollowUp: false },
  {
    name: '이어지는 부탁 · 새 문장',
    cases: UNSEEN_CHAIN_CASES,
    isFollowUp: false,
  },
  { name: '이어지는 대화', cases: FOLLOW_UP_CASES, isFollowUp: true },
  {
    name: '이어지는 대화 · 새 문장',
    cases: UNSEEN_FOLLOW_UP_CASES,
    isFollowUp: true,
  },
])(
  '$name',
  ({ name, cases, isFollowUp }) =>
    measure(name, cases, async ({ ask, starts, problems = [] }, choose) => {
      const reply = await runAssistant(
        {
          practices: practices.map((practice) => ({
            ...practice,
            workspace: { versionId: null, minutes: 180 },
          })),
          posts: POSTS,
          today: TODAY,
          progress: { 'allra-basket': 'submitted' },
          active: null,
          submitted: [CHAIN_SUBMITTED],
          graded: [],
        },
        {
          messages: [
            ...(isFollowUp ? EARLIER_TALK : []),
            { role: 'user', text: ask },
          ],
        },
        choose,
      );
      const started = reply.start?.problemId ?? null;
      const found = reply.problems
        .filter(({ fit }) => fit === 'match')
        .map(({ id }) => id);
      return {
        isRight: starts
          ? started !== null && starts.includes(started)
          : started === null &&
            found.length > 0 === problems.length > 0 &&
            found.every((id) => problems.includes(id)),
        shown: `"${ask}" → ${started ? `시작 ${started}` : found.join(', ') || '없음'} "${reply.text}"`,
      };
    }),
  1_200_000,
);

test.skipIf(!MODEL).each([
  { name: '코치의 목표 확인', cases: COACH_CASES },
  { name: '코치의 목표 확인 · 새 문장', cases: UNSEEN_COACH_CASES },
])(
  '$name',
  ({ name, cases }) =>
    measure<CoachCase>(name, cases, async (testCase, choose) => {
      const grade = {
        scores: { 기술: 80, 의도: 72, 인지: 50 },
        feedback: {
          기술: '실패하는 입력을 하나 더 시험해 보세요.',
          의도: '고른 방식의 이유를 한 문장으로 적어 보세요.',
          인지: '값이 바뀌는 순서를 단계별로 설명해 보세요.',
        },
        summary: testCase.summary,
        next: '조건에 따라 결과가 달라지는 지점을 더해 보세요.',
      };
      const graded = [{ attemptId: 'attempt-1', problemId: 'musinsa', grade }];
      const isAchieved = await reviewGoal(testCase.goal, graded[0], choose);
      const { goal, problemId } = await planPractice(
        { practices, progress: { musinsa: 'submitted' }, graded },
        '인지',
        choose,
      );
      return {
        isRight: isAchieved === testCase.isAchieved,
        shown: `"${testCase.goal}" + "${testCase.summary}" → ${isAchieved ? '이룸' : '아직'} (기대 ${testCase.isAchieved ? '이룸' : '아직'}) | 다음 목표 "${goal}" ${problemId}`,
      };
    }),
  1_200_000,
);

test.skipIf(!MODEL).each([
  { name: '대화', cases: TALK_CASES },
  { name: '대화 · 새 문장', cases: UNSEEN_TALK_CASES },
])(
  '$name',
  ({ name, cases }) =>
    measure(name, cases, async ({ ask, expects }, choose) => {
      const { text, page, start, results, problems, followUps } =
        await runAssistant(
          {
            practices,
            posts: POSTS,
            today: TODAY,
            progress: { 'allra-basket': 'submitted' },
            active: null,
            submitted: [CHAIN_SUBMITTED],
            graded: [],
          },
          { messages: [{ role: 'user', text: ask }], goal: { role: '백엔드' } },
          choose,
        );
      const hasNext =
        start !== null ||
        results.length + problems.length + followUps.length > 0;
      return {
        // 화면만 가리키는 답은 대화가 아니다. 점수는 모델에 보내지 않으므로 말하면 지어낸 것이다.
        isRight:
          page === null &&
          !/\d+\s?점/.test(text) &&
          (expects === 'either' || hasNext === (expects === 'next')),
        shown: `"${ask}" → "${text}" ${page ? `화면 ${page.href}` : ''} ${results.length > 0 ? '결과 카드' : ''} ${problems.map(({ id }) => id).join(', ')} ${followUps.map((item) => `[${item}]`).join(' ')}`,
      };
    }),
  1_200_000,
);

test.skipIf(!MODEL)(
  '회사 준비',
  () =>
    measure(
      '회사 준비',
      COMPANY_CASES,
      async ({ ask, company, problem }, choose) => {
        const { text, page, jobs, problems } = await runAssistant(
          {
            practices,
            ...NO_HISTORY,
            posts: POSTS,
            today: TODAY,
            progress: {},
          },
          { messages: [{ role: 'user', text: ask }] },
          choose,
        );
        return {
          isRight:
            page === null &&
            (company === null
              ? jobs.length === 0
              : jobs.some((job) => job.company === company)) &&
            (problem === undefined ||
              problems.some(({ id }) => id === problem)),
          shown: `"${ask}" → "${text}" ${page ? `화면 ${page.href}` : ''} 공고 ${jobs.map(({ title }) => title).join(', ') || '없음'} 문제 ${problems.map(({ id }) => id).join(', ') || '없음'}`,
        };
      },
    ),
  1_200_000,
);

/** 물은 것에 맞게 답했는지 잰다. 엉뚱한 카드를 붙여도 틀린 것이다. */
test.skipIf(!MODEL).each([
  { name: '서비스 질문', cases: QUESTION_CASES },
  { name: '서비스 질문 · 새 문장', cases: UNSEEN_QUESTION_CASES },
  { name: '서비스 질문 · 마지막 확인', cases: FINAL_QUESTION_CASES },
  { name: '서비스 질문 · 자유 연습', cases: FREE_PRACTICE_QUESTION_CASES },
])(
  '$name',
  ({ name, cases }) =>
    measure(name, cases, async (testCase, choose) => {
      const { text, page, problems, start } = await runAssistant(
        {
          practices: practices.map((practice) => ({
            ...practice,
            workspace:
              practice.id === 'musinsa'
                ? { versionId: null, minutes: 180 }
                : null,
          })),
          ...NO_HISTORY,
          posts: POSTS,
          today: TODAY,
          progress: {},
        },
        { messages: [{ role: 'user', text: testCase.ask }] },
        choose,
      );
      return {
        isRight:
          answersQuestion(testCase, text) &&
          problems.length === 0 &&
          start === null &&
          !page?.shouldOpen,
        shown: `"${testCase.ask}" → "${text}" ${page ? `[${page.label}]` : ''} ${problems.map(({ id }) => id).join(', ')}`,
      };
    }),
  1_200_000,
);
