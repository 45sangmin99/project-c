import { joinClassNames } from '@/lib/class-names';
import { ButtonLink } from '../ui/button';
import type { ProblemVersion, PublishedProblem } from './authored-problem';
import { ProblemStats } from './problem-stats';

function describeAttempts(versions: readonly ProblemVersion[]): string {
  const [latest, ...older] = versions;
  const oldest = older.at(-1);
  if (!oldest) {
    return '지금 공개한 버전의 풀이입니다.';
  }
  return older.length === 1
    ? `버전 ${oldest.number}과 버전 ${latest.number}를 합친 수입니다.`
    : `버전 ${oldest.number}부터 ${latest.number}까지 합친 수입니다.`;
}

interface PublishedResultProps {
  readonly problem: PublishedProblem;
}

export function PublishedResult({ problem }: PublishedResultProps) {
  const { id, content, versions, stats } = problem;
  const attemptCount = versions.reduce(
    (total, version) => total + version.attemptCount,
    0,
  );
  return (
    <article className="grid grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)] items-start gap-x-12 gap-y-5 border-t border-divider pt-[30px] pb-[34px] max-lg:grid-cols-1">
      <div>
        <p className="text-[1.5rem] leading-[1.42] font-[720] tracking-[-0.04em] text-pretty text-ink max-md:text-[1.3125rem]">
          “{content.request}”
        </p>
        <h3 className="title-sub mt-3.5">{content.title}</h3>
        <ul className="mt-1.5">
          {versions.map((version, index) => (
            <li
              key={version.number}
              className={joinClassNames(
                'text-cell grid grid-cols-[64px_116px_minmax(0,1fr)] gap-3 py-[7px] tabular-nums',
                index === 0 && 'font-semibold text-ink',
              )}
            >
              <span>버전 {version.number}</span>
              <span>{version.publishedAt} 공개</span>
              <span>{version.attemptCount}번 풀이</span>
            </li>
          ))}
        </ul>
        <div className="mt-4">
          <ButtonLink
            href={`/author/${id}`}
            size="small"
            aria-label={`${content.title} 새 버전 만들기`}
          >
            새 버전 만들기
          </ButtonLink>
        </div>
      </div>
      <ProblemStats
        {...stats}
        attemptCount={attemptCount}
        attemptNote={describeAttempts(versions)}
      />
    </article>
  );
}
