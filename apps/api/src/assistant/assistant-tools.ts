import type { JobStatus, PracticeProgress } from '@project-c/contracts';
import type { HiringPost } from '@project-c/contracts/hiring-posts';
import { z } from 'zod';
import { checkConditions, describeTraits } from './problem-traits.js';
import type {
  Practice,
  PracticeHistory,
  ProgressById,
} from './practice-library.js';

const MAX_RESULTS = 8;
const MAX_OTHERS = 40;
const MAX_TEXT_LENGTH = 2000;

export interface AssistantData extends PracticeHistory {
  readonly practices: readonly Practice[];
  readonly posts: readonly HiringPost[];
  /** 한국 날짜. YYYY-MM-DD */
  readonly today: string;
}

const words = z.array(z.string().trim().min(1).max(40)).max(8);
export const searchJobsSchema = z.strictObject({
  words: words.describe('회사 이름이나 직무. 예: ["무신사"], ["백엔드"]'),
});
export const searchProblemsSchema = z.strictObject({
  words: words.describe(
    '직무, 기술, 주제를 한 단어씩. 한글과 영어 표기를 함께 넣는다. 예: ["모바일","플러터","Flutter"]',
  ),
  onlyNew: z
    .boolean()
    .optional()
    .describe('이미 시작했거나 제출한 문제를 빼 달라고 할 때만 true'),
});
export const listMyProblemsSchema = z.strictObject({});

export const SITE_PAGES = {
  home: { label: '홈', href: '/home' },
  problems: { label: '문제 목록', href: '/problems' },
  activity: { label: '내 활동', href: '/activity' },
  connections: { label: 'AI 도구 연결', href: '/connections' },
  community: { label: '커뮤니티', href: '/community' },
  author: { label: '문제 출제', href: '/author' },
  guide: { label: '이용 가이드', href: '/guide' },
} as const;

export const openPageSchema = z.strictObject({
  page: z
    .enum([
      'home',
      'problems',
      'activity',
      'connections',
      'community',
      'author',
      'guide',
      'problem',
      'solve',
      'result',
    ])
    .describe(
      [
        'home: 홈, 첫 화면. 이번 주 연습 현황을 보는 곳',
        'problems: 전체 문제 목록',
        'activity: 내 활동. 풀이 기록과 리포트',
        'connections: AI 도구 연결. 계정 연결',
        'community: 커뮤니티 게시판. 질문과 풀이 공유',
        'author: 문제 출제. 새 문제를 직접 만들어 올리는 곳',
        'guide: 이용 가이드. 사이트를 쓰는 방법 전체',
        'problem: 문제 하나의 설명',
        'solve: 풀던 문제 이어서 풀기',
        'result: 제출한 문제의 결과',
      ].join('\n'),
    ),
  problemId: z
    .string()
    .nullable()
    .describe('problem, solve, result일 때 문제의 id. 아니면 null'),
  message: z
    .string()
    .trim()
    .max(300)
    .describe(
      '방법이나 위치를 물었을 때의 답. 해요체 한두 문장, 80자 안팎. 화면을 열었다고 말하지 않는다. 화면을 열어 달라고만 했으면 빈 문자열',
    ),
});

export function getJobStatus(post: HiringPost, today: string): JobStatus {
  if (post.deadline && post.deadline < today) {
    return 'closed';
  }
  return post.start && post.start > today ? 'upcoming' : 'open';
}

export function getProgress(
  progress: ProgressById,
  id: string,
): PracticeProgress {
  return progress[id] ?? 'not-started';
}

const normalize = (text: string): string =>
  text.toLowerCase().replace(/\s/g, '');

function rank<T>(
  items: readonly T[],
  searched: readonly string[],
  toText: (item: T) => string,
): T[] {
  const terms = [...new Set(searched.map(normalize))];
  return items
    .map((item) => {
      const text = normalize(toText(item));
      return {
        item,
        score: terms.filter((term) => text.includes(term)).length,
      };
    })
    .filter(({ score }) => score > 0)
    .toSorted((a, b) => b.score - a.score)
    .map(({ item }) => item);
}

export function searchJobs(
  { posts, today }: AssistantData,
  input: z.infer<typeof searchJobsSchema>,
): object {
  const found = rank(posts, input.words, (post) =>
    [post.company, post.brand, post.title, post.role, post.detail].join(' '),
  );
  return {
    total: found.length,
    jobs: found.slice(0, MAX_RESULTS).map((post) => ({
      url: post.url,
      company: post.company,
      title: post.title,
      role: post.role,
      stage: post.stage,
      detail: post.detail,
      startsOn: post.start ?? null,
      endsOn: post.deadline ?? null,
      status: getJobStatus(post, today),
      // 담당자가 공고에 연결해 둔 문제
      linkedProblemId: post.banner?.practiceId ?? null,
    })),
  };
}

export function toSearchText(practice: Practice): string {
  return [
    practice.title,
    practice.client,
    practice.job,
    practice.audience,
    practice.request,
    ...practice.keywords,
    practice.text,
  ].join(' ');
}

export function searchProblems(
  { practices, progress }: AssistantData,
  input: z.infer<typeof searchProblemsSchema>,
): object {
  const candidates = input.onlyNew
    ? practices.filter(({ id }) => getProgress(progress, id) === 'not-started')
    : practices;
  // 태그로 알아들은 말은 어느 문제가 그 조건을 채우는지 서버가 확정한다.
  const checked = checkConditions(practices, input.words).map((condition) => ({
    ...condition,
    problemIds: condition.problemIds.filter((id) =>
      candidates.some((practice) => practice.id === id),
    ),
  }));
  const untagged = candidates
    .filter(({ traits }) => !traits)
    .map(({ id }) => id);
  const countMet = ({ id }: Practice): number =>
    checked.filter(({ problemIds }) => problemIds.includes(id)).length;
  const searched = rank(candidates, input.words, toSearchText);
  const found = [
    ...new Set([
      ...candidates.filter((practice) => countMet(practice) > 0),
      ...searched,
    ]),
  ]
    .toSorted((a, b) => countMet(b) - countMet(a))
    .slice(0, MAX_RESULTS);
  const missing = input.words.filter(
    (word) =>
      rank(candidates, [word], toSearchText).length === 0 &&
      !checked.some((condition) => condition.word === word),
  );
  return {
    ...(checked.length > 0 && { checked }),
    ...(checked.length > 0 && untagged.length > 0 && { untagged }),
    // 모델이 한글 표기로만 찾고 없다고 답하는 일이 많아 다시 찾게 한다.
    ...(missing.length > 0 && {
      notFound: missing,
      hint: '지문에는 다른 표기로 적혀 있을 수 있다. 없다고 답하기 전에 notFound를 영어 원래 표기나 비슷한 말로 바꿔 한 번 더 찾는다. 예: 쿠버네티스 → Kubernetes',
    }),
    problems: found.map((practice) => ({
      id: practice.id,
      title: practice.title,
      client: practice.client,
      job: practice.job,
      request: practice.request,
      keywords: practice.keywords,
      timeLimitMinutes: practice.timeLimitMinutes,
      progress: getProgress(progress, practice.id),
      ...(practice.traits && describeTraits(practice.traits)),
      // 문제마다 지문을 다시 읽으러 오지 않게 함께 준다.
      text: practice.text.slice(0, MAX_TEXT_LENGTH),
    })),
    // 표기가 달라 걸리지 않은 문제를 모델이 제목으로 알아볼 수 있게 한다.
    others: candidates
      .filter((practice) => !found.includes(practice))
      .slice(0, MAX_OTHERS)
      .map(({ id, title, job, timeLimitMinutes }) => ({
        id,
        title,
        job,
        timeLimitMinutes,
      })),
  };
}

export function listMyProblems({ practices, progress }: AssistantData): object {
  return {
    problems: practices
      .filter(({ id }) => getProgress(progress, id) !== 'not-started')
      .map(({ id, title, job }) => ({
        id,
        title,
        job,
        progress: getProgress(progress, id),
      })),
  };
}

/** 열어 달라는 말이 없으면 버튼만 보여 준다. "무신사 들어가려면"은 화면으로 들어가자는 말이 아니다. 모델은 물어보기만 해도 여는 일이 많아 맡기지 않는다. */
export function asksToOpen(text: string): boolean {
  return /열어|켜\s?줘|띄워|이동|들어가(?!려|고|면|는|기)|들어갈래|(?:으로|로)\s?가(?:줘|자|\s|$)|가\s?줘|보여\s?줘|이어서|이어\s?풀/.test(
    text,
  );
}
