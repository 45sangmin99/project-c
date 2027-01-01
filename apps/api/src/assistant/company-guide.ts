import type { AssistantReply, AssistantRequest } from '@project-c/contracts';
import type { HiringPost } from '@project-c/contracts/hiring-posts';
import { type AssistantData, getJobStatus } from './assistant-tools.js';
import { listJobs } from './greeting.js';
import { createReply, toJobCard, toPracticeCard } from './practice-actions.js';

const MAX_JOBS = 3;
const CAREER =
  /들어가려|들어가고|들어갈|가고\s?싶|입사|취업|취직|이직|합격|붙으려|붙고|지원하|지원할|전형|뽑|준비|채용|인재상|면접|시험|테스트|\btest\b/i;
/** 찾거나 열어 달라는 부탁. 조건이 더 있을 수 있어 여기서 답하지 않는다. */
const REQUESTS_ITEM =
  /문제|과제|공고|화면|페이지|목록|열어|보여|추천|골라|찾아|말고/;

const normalize = (text: string): string =>
  text.normalize('NFKC').toLowerCase().replace(/\s/g, '');

/** 입사나 진로를 묻는 말. 모델은 여기에도 화면을 열려고 한다. */
export function asksAboutCareer(text: string): boolean {
  return CAREER.test(text) && !REQUESTS_ITEM.test(text);
}

function describePost(
  { company, title, stage, detail, start, deadline }: HiringPost,
  status: ReturnType<typeof getJobStatus>,
): string {
  const day = (date: string): string => {
    const [, month, date_] = date.split('-').map(Number);
    return `${month}월 ${date_}일`;
  };
  const schedule =
    status === 'closed'
      ? '이 공고는 마감됐지만 다음을 준비할 때 참고할 수 있어요.'
      : status === 'upcoming' && start
        ? `접수는 ${day(start)}에 시작해요.`
        : deadline
          ? `접수는 ${day(deadline)}에 마감해요.`
          : '';
  return [
    `${company}의 ‘${title}’ 공고에는 ‘${stage}’ 전형이 있어요.`,
    detail,
    schedule,
  ]
    .filter(Boolean)
    .join(' ');
}

/**
 * "무신사 들어가려면 뭐 해야 해?"처럼 아는 회사의 준비를 물으면 공고의 전형과 일정, 연습할 문제로 답한다.
 * 모두 서버에 있는 사실이라 모델에 맡기지 않는다. 모르는 회사면 null이다.
 */
export function guideToCompany(
  data: AssistantData,
  { messages }: AssistantRequest,
): AssistantReply | null {
  const text = messages.at(-1)?.text ?? '';
  if (!asksAboutCareer(text)) {
    return null;
  }
  const { posts, practices, progress, today } = data;
  const asked = normalize(text);
  const isAsked = (name: string): boolean =>
    normalize(name).length >= 2 && asked.includes(normalize(name));
  const found = posts
    .filter(({ company, brand }) => isAsked(company) || isAsked(brand))
    .map((post) => ({ post, status: getJobStatus(post, today) }))
    // 마감된 공고는 뒤에 둔다.
    .toSorted(
      (a, b) => Number(a.status === 'closed') - Number(b.status === 'closed'),
    );
  const linkedId = found.find(({ post }) => post.banner)?.post.banner
    ?.practiceId;
  const linked = practices.find(({ id }) => id === linkedId);
  const practice =
    linked ?? practices.find(({ client }) => client.split('·').some(isAsked));
  if (found.length === 0 && !practice) {
    return null;
  }
  const open = found.filter(({ status }) => status !== 'closed');
  const shown = (open.length > 0 ? open : found).slice(0, MAX_JOBS);
  const opening =
    shown.length > 0
      ? describePost(shown[0].post, shown[0].status)
      : '이 회사의 공고는 아직 목록에 없어요. 대신 이 회사의 문제로 연습할 수 있어요.';
  return createReply(
    practice
      ? opening
      : `${opening} 이 회사에 맞춘 문제는 아직 없어요. 준비하는 직무를 고르면 비슷한 문제를 찾아 드려요.`,
    {
      jobs: shown.map(({ post }) => toJobCard(post, today)),
      problems: practice
        ? [
            toPracticeCard(practice, progress, {
              fit: 'match',
              reason: linked
                ? '이 공고를 준비할 때 풀어 보면 좋은 문제예요.'
                : '이 회사의 문제예요.',
            }),
          ]
        : [],
      followUps: practice
        ? []
        : listJobs(data)
            .slice(0, MAX_JOBS)
            .map((job) => `${job} 문제 추천해줘`),
    },
  );
}
