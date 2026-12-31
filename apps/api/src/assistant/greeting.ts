import type {
  Coach,
  GreetingReply,
  GreetingRequest,
} from '@project-c/contracts';
import type { HiringPost } from '@project-c/contracts/hiring-posts';
import { type AssistantData, getProgress } from './assistant-tools.js';
import { getResumeHref, offerStart } from './practice-actions.js';
import { findWeakAxis, listCoachCandidates } from './practice-coach.js';
import type { Practice } from './practice-library.js';
import { checkConditions } from './problem-traits.js';

const DAY_MS = 86_400_000;
/** 이보다 오래된 평가는 공고 일정과 준비 목표를 먼저 본 뒤에 권한다. */
const NEW_RESULT_DAYS = 3;
/** 질문에 답하지 않은 제출을 이만큼만 알린다. */
const UNANSWERED_DAYS = 7;
const DEADLINE_DAYS = 14;
const OPENING_DAYS = 7;
const MAX_TOPICS = 3;

type Goal = NonNullable<GreetingRequest['goal']>;
/** 목표의 회사와 직무 가운데 문제가 채우는 것 */
type Basis = 'both' | 'company' | 'role';

export type Situation =
  | { readonly kind: 'resume' | 'answer'; readonly practice: Practice }
  | { readonly kind: 'review'; readonly practice: Practice }
  | {
      readonly kind: 'deadline';
      readonly practice: Practice;
      readonly post: HiringPost;
    }
  | {
      readonly kind: 'goal';
      readonly practice: Practice;
      readonly goal: Goal;
      readonly basis: Basis;
    }
  | { readonly kind: 'ask'; readonly goal: Goal | null }
  | { readonly kind: 'none' };

const normalize = (text: string): string =>
  text.normalize('NFKC').toLowerCase().replace(/\s/g, '');

const daysUntil = (date: string, today: string): number =>
  Math.round((Date.parse(date) - Date.parse(today)) / DAY_MS);

function isWithin(date: Date, today: string, days: number): boolean {
  return Date.parse(today) - date.getTime() <= days * DAY_MS;
}

function findPosts({ posts }: AssistantData, company: string): HiringPost[] {
  const name = normalize(company);
  return posts.filter((post) =>
    [post.company, post.brand].some((value) => normalize(value) === name),
  );
}

/** 아직 풀지 않은 문제에서 목표에 맞는 것을 고른다. 바로 시작할 수 있는 문제가 먼저다. */
function matchGoal(
  data: AssistantData,
  { company, role }: Goal,
  excluded: readonly string[],
): { readonly practice: Practice; readonly basis: Basis } | null {
  const fresh = data.practices
    .filter(
      ({ id }) =>
        !excluded.includes(id) &&
        getProgress(data.progress, id) === 'not-started',
    )
    .toSorted(
      (a, b) => Number(b.workspace !== null) - Number(a.workspace !== null),
    );
  const linked = new Set(
    company
      ? findPosts(data, company).map((post) => post.banner?.practiceId)
      : [],
  );
  const isCompany = ({ id, client }: Practice): boolean =>
    company !== undefined &&
    (linked.has(id) || normalize(client).includes(normalize(company)));
  const inRole = new Set(
    role
      ? checkConditions(data.practices, [role]).flatMap(
          ({ problemIds }) => problemIds,
        )
      : [],
  );
  const isRole = ({ id, job }: Practice): boolean =>
    role !== undefined &&
    (inRole.has(id) || normalize(job).includes(normalize(role)));
  const both = fresh.find((item) => isCompany(item) && isRole(item));
  if (both) {
    return { practice: both, basis: 'both' };
  }
  const byCompany = fresh.find(isCompany);
  if (byCompany) {
    return { practice: byCompany, basis: 'company' };
  }
  const byRole = fresh.find(isRole);
  return byRole ? { practice: byRole, basis: 'role' } : null;
}

/** 곧 접수를 시작하거나 마감하는 목표 회사의 공고 */
function findUrgentPost(
  data: AssistantData,
  company: string,
): HiringPost | undefined {
  return findPosts(data, company).find(({ start, deadline }) => {
    const opensIn = start ? daysUntil(start, data.today) : 0;
    if (opensIn > 0) {
      return opensIn <= OPENING_DAYS;
    }
    const closesIn = deadline ? daysUntil(deadline, data.today) : -1;
    return closesIn >= 0 && closesIn <= DEADLINE_DAYS;
  });
}

/** 지금 가장 도움이 될 것 하나. 위에서부터 맞는 것을 고른다. */
export function findSituation(
  data: AssistantData,
  { goal, excluded }: GreetingRequest,
): Situation {
  const find = (id: string | undefined): Practice | undefined =>
    data.practices.find((practice) => practice.id === id);
  // 한 번에 한 문제만 풀 수 있어 풀던 문제가 있으면 다른 문제를 권하지 않는다.
  const active = find(data.active?.problemId);
  if (active) {
    return { kind: 'resume', practice: active };
  }
  const unanswered = data.submitted.find(
    ({ problemId, submittedAt, grade }) =>
      grade === null &&
      !excluded.includes(problemId) &&
      isWithin(submittedAt, data.today, UNANSWERED_DAYS),
  );
  const unansweredPractice = find(unanswered?.problemId);
  if (unansweredPractice) {
    return { kind: 'answer', practice: unansweredPractice };
  }
  const next =
    data.graded.length > 0
      ? listCoachCandidates({
          ...data,
          practices: data.practices.filter(({ id }) => !excluded.includes(id)),
        })[0]
      : undefined;
  const review = next && ({ kind: 'review', practice: next } as const);
  const hasNewResult = data.submitted.some(
    ({ submittedAt, grade }) =>
      grade !== null && isWithin(submittedAt, data.today, NEW_RESULT_DAYS),
  );
  if (review && hasNewResult) {
    return review;
  }
  const matched = goal && matchGoal(data, goal, excluded);
  if (matched) {
    const post =
      goal.company && matched.basis !== 'role'
        ? findUrgentPost(data, goal.company)
        : undefined;
    return post
      ? { kind: 'deadline', practice: matched.practice, post }
      : { kind: 'goal', goal, ...matched };
  }
  if (review) {
    return review;
  }
  return excluded.length > 0 ? { kind: 'none' } : { kind: 'ask', goal };
}

function describeGoal({ company, role }: Goal): string {
  return [company, role].filter(Boolean).join(' ');
}

function describeSchedule(
  { company, start, deadline }: HiringPost,
  today: string,
): string {
  const opensIn = start ? daysUntil(start, today) : 0;
  if (opensIn > 0) {
    return `${company} 공고가 ${opensIn}일 뒤에 접수를 시작해요. 그 전에 이 문제를 풀어 볼까요?`;
  }
  const closesIn = daysUntil(deadline ?? today, today);
  return `${company} 공고가 ${closesIn === 0 ? '오늘' : `${closesIn}일 뒤에`} 마감돼요. 이 문제로 준비해 볼까요?`;
}

function describeMatch(goal: Goal, basis: Basis): string {
  if (basis === 'role' && goal.company) {
    return `새로 풀 ${goal.company} 문제가 없어서, 같은 직무의 문제를 골랐어요.`;
  }
  if (basis === 'company' && goal.role) {
    return `${goal.company} 문제를 골라 봤어요. ${goal.role} 직무와는 다를 수 있어요.`;
  }
  return `‘${describeGoal(goal)}’ 준비에 맞는 문제를 골라 봤어요.`;
}

/** 권하는 이유는 아는 사실로만 쓴다. */
function describePractice(
  { id, job, traits }: Practice,
  { progress }: AssistantData,
): string {
  if (getProgress(progress, id) !== 'not-started') {
    return '전에 푼 문제예요. 다시 풀면 달라진 점을 견줄 수 있어요.';
  }
  const topics = (traits?.tags ?? [])
    .filter(({ kind }) => kind === 'topic')
    .slice(0, MAX_TOPICS)
    .map(({ name }) => name);
  return [
    `아직 풀지 않은 ${job} 문제예요.`,
    ...(topics.length > 0 ? [`다루는 것: ${topics.join(', ')}`] : []),
  ].join(' ');
}

/** 풀지 않은 문제가 있는 직무 */
function listJobs({ practices, progress }: AssistantData): string[] {
  return [
    ...new Set(
      practices
        .filter(({ id }) => getProgress(progress, id) === 'not-started')
        .flatMap(({ traits }) => (traits ? [traits.job] : [])),
    ),
  ];
}

export function chooseGreeting(
  data: AssistantData,
  situation: Situation,
  coach: Coach | null,
): GreetingReply {
  const base = {
    problem: null,
    start: null,
    link: null,
    jobs: [],
    canChange: false,
  };
  if (situation.kind === 'none') {
    return {
      ...base,
      kind: 'none',
      text: '지금 권할 다른 문제가 없어요. 원하는 조건을 말해 주면 찾아 볼게요.',
    };
  }
  if (situation.kind === 'ask') {
    const jobs = listJobs(data);
    return {
      ...base,
      kind: 'ask',
      text:
        jobs.length === 0
          ? '공개된 문제를 모두 풀어 봤어요. 다시 풀고 싶은 문제를 말해 주면 찾아 드려요.'
          : situation.goal
            ? `‘${describeGoal(situation.goal)}’에 맞는 새 문제는 아직 없어요. 가까운 직무를 고르면 찾아 드려요.`
            : '어떤 직무를 준비하세요? 고르면 맞는 문제를 바로 찾아 드려요.',
      jobs,
    };
  }
  const planned =
    situation.kind === 'review' &&
    data.practices.find(({ id }) => id === coach?.problem.id);
  const practice = planned || situation.practice;
  const { id, title, client, job, request, timeLimitMinutes } = practice;
  const reply = {
    ...base,
    problem: {
      id,
      title,
      client,
      job,
      request,
      timeLimitMinutes,
      progress: getProgress(data.progress, id),
      fit: 'match' as const,
      reason:
        planned && coach
          ? coach.problem.reason
          : describePractice(practice, data),
      href: `/problems/${id}`,
    },
  };
  if (situation.kind === 'resume') {
    return {
      ...reply,
      kind: 'resume',
      text: '풀던 문제가 있어요. 이어서 할까요?',
      problem: { ...reply.problem, reason: '제출하지 않고 멈춘 문제예요.' },
      link: { label: '이어서 풀기', href: getResumeHref(data.active, id) },
    };
  }
  if (situation.kind === 'answer') {
    return {
      ...reply,
      kind: 'answer',
      text: '제출한 문제의 질문에 아직 답하지 않았어요. 답하면 평가를 받을 수 있어요.',
      problem: { ...reply.problem, reason: '제출한 뒤 질문이 남은 문제예요.' },
      link: { label: '질문에 답하기', href: `/problems/${id}/result` },
      canChange: true,
    };
  }
  const { start } = offerStart(data, practice, false);
  const offer = {
    ...reply,
    start,
    link: start ? null : { label: '문제 보기', href: `/problems/${id}` },
    canChange: true,
  };
  switch (situation.kind) {
    case 'review':
      return {
        ...offer,
        kind: 'review',
        text: `${coach?.fact ?? findWeakAxis(data.graded).fact} 이 문제로 연습해 볼까요?`,
      };
    case 'deadline':
      return {
        ...offer,
        kind: 'deadline',
        text: describeSchedule(situation.post, data.today),
      };
    case 'goal':
      return {
        ...offer,
        kind: 'goal',
        text: describeMatch(situation.goal, situation.basis),
      };
  }
}
