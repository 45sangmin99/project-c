import type {
  AssistantReply,
  PracticeCard,
  PracticeResultCard,
  WrittenGrade,
} from '@project-c/contracts';
import type { HiringPost } from '@project-c/contracts/hiring-posts';
import {
  type AssistantData,
  getJobStatus,
  getProgress,
} from './assistant-tools.js';
import type { Practice, PracticeHistory } from './practice-library.js';

const MAX_RESULTS = 3;
const AXES = ['기술', '의도', '인지'] as const;

export function createReply(
  text: string,
  parts: Partial<AssistantReply> = {},
): AssistantReply {
  return {
    text,
    page: null,
    start: null,
    results: [],
    jobs: [],
    problems: [],
    followUps: [],
    ...parts,
  };
}

/**
 * 풀이 화면은 진행 중인 연습의 번호 없이 열면 새 작업 공간을 만든다.
 * 모르는 사이에 시작되지 않도록, 번호가 없으면 문제 화면으로 보낸다.
 */
export function getResumeHref(
  active: PracticeHistory['active'],
  problemId: string,
): string {
  return active?.problemId === problemId
    ? `/problems/${problemId}/solve?attempt=${active.attemptId}`
    : `/problems/${problemId}`;
}

export function toPracticeCard(
  practice: Practice,
  progress: AssistantData['progress'],
  { fit, reason }: Pick<PracticeCard, 'fit' | 'reason'>,
): PracticeCard {
  const { id, title, client, job, request, timeLimitMinutes } = practice;
  return {
    id,
    title,
    client,
    job,
    request,
    timeLimitMinutes,
    progress: getProgress(progress, id),
    fit,
    reason,
    canStart: practice.workspace !== null,
    href: `/problems/${id}`,
  };
}

export function toJobCard(
  post: HiringPost,
  today: string,
): AssistantReply['jobs'][number] {
  const { url, company, title, role, stage, detail } = post;
  return {
    url,
    company,
    title,
    role,
    stage,
    detail,
    startsOn: post.start ?? null,
    endsOn: post.deadline ?? null,
    status: getJobStatus(post, today),
  };
}

/** 풀이 환경이 없는 문제를 시작하자고 하면 이유를 알리고, 바로 풀 수 있는 문제를 권한다. */
function offerInstead(
  { id, title }: Practice,
  practices: readonly Practice[],
  progress: AssistantData['progress'],
): AssistantReply {
  const text = `‘${title}’ 문제는 아직 사이트에서 풀 수 없어요. 문제 설명은 볼 수 있어요.`;
  const page = {
    label: '문제 설명 보기',
    href: `/problems/${id}`,
    shouldOpen: false,
  };
  const ready = practices.filter(({ workspace }) => workspace);
  const other =
    ready.find((item) => getProgress(progress, item.id) === 'not-started') ??
    ready[0];
  if (!other) {
    return createReply(text, { page });
  }
  return createReply(
    `${text} 대신 ‘${other.title}’ 문제는 바로 시작할 수 있어요. 해 볼까요?`,
    {
      page,
      problems: [
        toPracticeCard(other, progress, {
          fit: 'close',
          reason: '지금 사이트에서 바로 풀 수 있는 문제예요.',
        }),
      ],
      followUps: [`‘${other.title}’ 문제 시작할래`],
    },
  );
}

/** 시작할지 묻기만 한다. 작업 공간은 사용자가 카드의 버튼을 누른 뒤 풀이 화면이 만든다. */
export function offerStart(
  { practices, progress, active }: AssistantData,
  practice: Practice,
  shouldOpen: boolean,
): AssistantReply {
  const detailHref = `/problems/${practice.id}`;
  if (active) {
    const href = getResumeHref(active, active.problemId);
    if (active.problemId === practice.id) {
      return createReply(
        shouldOpen ? '풀던 문제를 열게요.' : '이미 풀고 있는 문제예요.',
        { page: { label: '이어서 풀기', href, shouldOpen } },
      );
    }
    const title = practices.find(({ id }) => id === active.problemId)?.title;
    return createReply(
      `${title ? `“${title}” 문제를` : '다른 문제를'} 풀고 있어요. 한 번에 한 문제만 풀 수 있어서, 먼저 제출하거나 그만둔 뒤에 시작할 수 있어요.`,
      { page: { label: '풀던 문제 열기', href, shouldOpen: false } },
    );
  }
  if (!practice.workspace) {
    return offerInstead(practice, practices, progress);
  }
  const { versionId, minutes } = practice.workspace;
  const state = getProgress(progress, practice.id);
  return createReply('이 문제로 연습을 시작할까요?', {
    start: {
      problemId: practice.id,
      title: practice.title,
      client: practice.client,
      timeLimitMinutes: minutes,
      isRetry: state === 'submitted' || state === 'completed',
      href: `${detailHref}/solve${versionId ? `?version=${versionId}` : ''}`,
      detailHref,
    },
  });
}

export function toGradeCard({
  scores,
  feedback,
  summary,
}: WrittenGrade): NonNullable<PracticeResultCard['grade']> {
  const lowest = AXES.reduce((a, b) => (scores[b] < scores[a] ? b : a));
  const isEven = AXES.every((axis) => scores[axis] === scores[lowest]);
  return {
    scores,
    summary,
    focus: isEven ? null : { axis: lowest, action: feedback[lowest] },
  };
}

/** 저장된 평가를 그대로 보여 준다. 점수는 모델에 보내지 않는다. */
export function showResults(
  { practices, progress, submitted }: AssistantData,
  problemId: string | null,
  shouldOpen: boolean,
): AssistantReply {
  const cards = practices
    .flatMap((practice): PracticeResultCard[] => {
      const { id, title, client } = practice;
      const attempt = submitted.find((item) => item.problemId === id);
      const state = getProgress(progress, id);
      if (
        (problemId !== null && problemId !== id) ||
        (!attempt && state !== 'submitted' && state !== 'completed')
      ) {
        return [];
      }
      return [
        {
          problemId: id,
          title,
          client,
          submittedAt: attempt?.submittedAt.toISOString() ?? null,
          grade: attempt?.grade ? toGradeCard(attempt.grade) : null,
          note: attempt?.grade
            ? null
            : attempt
              ? '결과 화면의 질문에 답하면 평가를 받을 수 있어요.'
              : '제출한 기록은 있지만 평가는 없어요.',
          href: `/problems/${id}/result`,
        },
      ];
    })
    // 날짜를 모르는 예전 기록은 뒤에 둔다.
    .toSorted((a, b) =>
      (b.submittedAt ?? '').localeCompare(a.submittedAt ?? ''),
    )
    .slice(0, MAX_RESULTS);
  if (cards.length === 0) {
    return problemId === null
      ? createReply('아직 제출한 문제가 없어요.')
      : createReply('이 문제는 아직 제출하지 않았어요.', {
          page: {
            label: '문제 보기',
            href: `/problems/${problemId}`,
            shouldOpen: false,
          },
        });
  }
  if (shouldOpen && cards.length === 1) {
    return createReply('제출 결과를 열게요.', {
      page: { label: '결과 보기', href: cards[0].href, shouldOpen: true },
    });
  }
  return createReply(
    cards.length === 1
      ? '제출한 결과예요.'
      : `최근에 제출한 문제 ${cards.length}개의 결과예요.`,
    { results: cards },
  );
}
