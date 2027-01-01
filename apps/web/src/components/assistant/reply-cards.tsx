import { IconArrowRight, IconExternalLink } from '@tabler/icons-react';
import type { AssistantReply } from '@project-c/contracts';
import {
  PracticeLink,
  usePracticeNavigation,
} from '@/components/solver/practice/practice-links';
import { hasStudioPreview } from '../solver/practice/practice-surface';
import { ButtonLink } from '../ui/button';
import { Icon } from '../ui/icon';

const PROGRESS_LABELS: Readonly<
  Record<AssistantReply['problems'][number]['progress'], string | null>
> = {
  'not-started': null,
  'in-progress': '풀이 중',
  paused: '일시 정지',
  submitted: '제출함',
  completed: '완료',
};

const AXES = ['기술', '의도', '인지'] as const;
const submittedOn = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul',
  month: 'long',
  day: 'numeric',
});

function StartCard({
  offer: { title, client, timeLimitMinutes, isRetry, href, detailHref },
}: {
  readonly offer: NonNullable<AssistantReply['start']>;
}) {
  const openGuide = usePracticeNavigation(detailHref);
  const onNavigate = /[?&](attempt=|prepared=1|preview=1)/.test(href)
    ? undefined
    : openGuide;
  return (
    <section
      aria-label="연습 시작"
      className="mt-2.5 rounded-control border border-line bg-surface px-3.5 py-3"
    >
      <p className="text-caption text-muted">{client}</p>
      <h3 className="title-sub mt-0.5 text-ink">{title}</h3>
      <p className="text-chat mt-1 text-body">
        {onNavigate ? (
          '응시 방식을 정하고 과제 안내를 읽는 동안 작업 공간을 준비해요.'
        ) : /[?&](attempt=|workspace=1|prepared=1)/.test(href) ? (
          <>
            누르면 작업 공간을 준비해요.
            {timeLimitMinutes &&
              ` 제한 시간 ${timeLimitMinutes}분은 AI 도구를 고르고 시작할 때부터 흘러요.`}
          </>
        ) : hasStudioPreview(detailHref) ? (
          '바로 자유 연습을 시작해요. 예시 답변과 리포트를 볼 수 있어요.'
        ) : (
          '브라우저에서 자유 연습을 시작해요. 실제 응시 기록은 남지 않아요.'
        )}
        {isRetry && ' 전에 제출한 결과는 지워지지 않아요.'}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        {/* 풀이 화면은 열기만 해도 작업 공간을 만들므로 미리 불러오지 않는다. */}
        <ButtonLink
          href={href}
          onNavigate={onNavigate}
          variant="primary"
          size="small"
          prefetch={false}
        >
          {isRetry ? '다시 연습 시작' : '연습 시작'}
        </ButtonLink>
        <ButtonLink href={detailHref} size="small">
          문제 먼저 보기
        </ButtonLink>
      </div>
    </section>
  );
}

function ResultCard({
  result: { title, client, submittedAt, grade, note, href },
}: {
  readonly result: AssistantReply['results'][number];
}) {
  return (
    <li className="rounded-control border border-line bg-surface px-3.5 py-3">
      <p className="text-caption text-muted">
        {client}
        {submittedAt && ` · ${submittedOn.format(new Date(submittedAt))} 제출`}
      </p>
      <h3 className="title-sub mt-0.5 text-ink">{title}</h3>
      {grade && (
        <>
          <dl className="mt-2.5 grid grid-cols-3 gap-2">
            {AXES.map((axis) => (
              <div key={axis} className="rounded-small bg-soft px-2.5 py-1.5">
                <dt className="text-caption text-muted">{axis}</dt>
                <dd className="title-sub text-ink tabular-nums">
                  {grade.scores[axis]}점
                </dd>
              </div>
            ))}
          </dl>
          <p className="text-chat mt-2.5 text-body">{grade.summary}</p>
          {grade.focus && (
            <p className="text-chat mt-1.5 text-ink">
              <strong className="font-semibold">
                가장 낮은 {grade.focus.axis}, 다음에 해 볼 일
              </strong>
              <br />
              {grade.focus.action}
            </p>
          )}
        </>
      )}
      {note && <p className="text-chat mt-1 text-body">{note}</p>}
      <ButtonLink href={href} size="small" prefetch={false} className="mt-3">
        {grade ? '결과 자세히 보기' : '결과 화면 열기'}
        <Icon icon={IconArrowRight} size={15} />
      </ButtonLink>
    </li>
  );
}

function describePeriod({
  startsOn,
  endsOn,
  status,
}: AssistantReply['jobs'][number]): string {
  if (status === 'closed') {
    return '마감';
  }
  if (status === 'upcoming') {
    return `${startsOn} 접수 시작`;
  }
  return endsOn ? `${endsOn} 마감` : '접수 중';
}

interface ReplyCardsProps {
  readonly reply: AssistantReply;
}

/** 답변과 함께 온 연습 시작, 제출 결과, 공고, 문제, 화면 버튼 */
export function ReplyCards({
  reply: { start, results, jobs, problems, page },
}: ReplyCardsProps) {
  return (
    <>
      {start && <StartCard offer={start} />}
      {results.length > 0 && (
        <ul className="mt-2.5 grid gap-2">
          {results.map((result) => (
            <ResultCard key={result.problemId} result={result} />
          ))}
        </ul>
      )}
      {jobs.length > 0 && (
        <ul className="mt-2.5 grid gap-1.5">
          {jobs.map((job) => (
            <li key={job.url}>
              <a
                href={job.url}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-between gap-3 rounded-control bg-soft px-3.5 py-2.5 hover:bg-row-hover"
              >
                <span className="min-w-0">
                  <span className="label-button block truncate text-ink">
                    {job.title}
                  </span>
                  <span className="text-caption text-muted">
                    {job.company} · {describePeriod(job)}
                  </span>
                </span>
                <Icon
                  icon={IconExternalLink}
                  size={16}
                  className="shrink-0 text-muted"
                />
              </a>
            </li>
          ))}
        </ul>
      )}
      {problems.length > 0 && (
        <ul className="mt-2.5 grid gap-2">
          {problems.map((problem) => {
            const progress = PROGRESS_LABELS[problem.progress];
            return (
              <li key={problem.id}>
                <PracticeLink
                  href={problem.href}
                  className="group block rounded-control border border-line bg-surface px-3.5 py-3 hover:border-control-border-hover"
                >
                  <span className="text-caption text-muted">
                    {problem.client} · {problem.job}
                    {progress && ` · ${progress}`}
                    {problem.canStart && (
                      <strong className="font-semibold text-ink">
                        {' · 바로 시작 가능'}
                      </strong>
                    )}
                  </span>
                  <span className="title-sub mt-0.5 block text-ink group-hover:text-blue-hover">
                    {problem.title}
                  </span>
                  <span className="text-chat mt-1 block text-body">
                    {problem.reason}
                  </span>
                </PracticeLink>
              </li>
            );
          })}
        </ul>
      )}
      {page && !page.shouldOpen && (
        <ButtonLink
          href={page.href}
          size="small"
          prefetch={false}
          className="mt-2.5"
        >
          {page.label}
          <Icon icon={IconArrowRight} size={15} />
        </ButtonLink>
      )}
    </>
  );
}
