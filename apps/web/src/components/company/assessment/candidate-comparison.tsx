'use client';

import {
  SKILLS,
  type AssessmentData,
  type Attempt,
  type ExamOpening,
} from '@project-c/contracts';
import { IconChevronDown, IconSparkles } from '@tabler/icons-react';
import { useSearchParams } from 'next/navigation';
import { useId, useMemo, useState } from 'react';
import { joinClassNames } from '@/lib/class-names';
import { assessmentRow, type CompanyListRow } from './company-list';
import { ResultRadar } from '../../report/result-radar';
import { TextLink } from '../../ui/button';
import { Select, TextInput } from '../../ui/fields';
import { Icon } from '../../ui/icon';
import { BackLink, EmptyState } from '../../ui/layout';
import { createApplicantHref } from '../applicant-result';
import { findReturn } from '../return-path';
import { formatScore } from '../analysis/analysis';
import {
  describeApproach,
  explainSkill,
  type CandidateScore,
  skillProfile,
  sortCandidates,
  type Candidate,
  type SkillProfile,
} from './candidates';
import { localDay } from './examples';
import { useWorkspace } from './use-workspace';

export function CandidateComparison({
  examId,
  opening,
  server,
  standard,
}: {
  readonly examId: string;
  /** 이 평가를 연결한 채용 공고 */
  readonly opening?: ExamOpening | null;
  readonly server?: AssessmentData;
  readonly standard?: CompanyListRow;
}) {
  const { workspace, error } = useWorkspace(
    standard ? { assessments: [], attempts: [], reviews: [] } : server,
  );
  const params = useSearchParams();
  const exam = useMemo(() => {
    if (standard) {
      return standard;
    }
    const match = workspace?.assessments.find(
      (item) => item.id === examId && item.status !== 'draft',
    );
    return match && workspace
      ? assessmentRow(workspace, match, { withdrawn: server?.withdrawn })
      : null;
  }, [standard, workspace, examId, server?.withdrawn]);
  const back = new URLSearchParams(params);
  if (!server && !standard) {
    back.set('mode', 'trial');
  } else {
    back.delete('mode');
  }
  const destination = findReturn(back, examId, opening);
  back.set('exam', examId);
  return (
    <main className="container pt-8 pb-18">
      <BackLink href={destination.href}>{destination.label}</BackLink>
      <h1 className="title-page mt-4">지원자 역량 비교</h1>
      {error ? (
        <p className="mt-5 text-red" role="alert">
          {error}
        </p>
      ) : !workspace ? (
        <p role="status" className="mt-5 text-muted">
          지원자를 불러오는 중입니다.
        </p>
      ) : !exam ? (
        <EmptyState
          title="평가를 찾을 수 없습니다"
          description="평가를 발행한 브라우저에서 다시 열어 주세요."
        />
      ) : (
        <Directory exam={exam} query={back.toString()} />
      )}
    </main>
  );
}

interface DirectoryProps {
  readonly exam: CompanyListRow;
  readonly query: string;
}
const COLUMNS =
  'grid min-w-0 grid-cols-[minmax(0,1fr)_var(--space-88)_var(--icon-button)] items-center gap-x-3 gap-y-3 px-4 md:grid-cols-[minmax(0,1fr)_var(--space-96)_var(--space-112)_var(--icon-button)] md:gap-x-4 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1.2fr)_minmax(0,5.9fr)_minmax(0,1.2fr)_var(--icon-button)] lg:px-5';
const SKILL_COLUMNS =
  'grid min-w-0 grid-cols-3 gap-x-3 gap-y-4 md:grid-cols-6 lg:w-11/12 lg:justify-self-center lg:gap-x-2';

function Directory({ exam, query }: DirectoryProps) {
  const [term, setTerm] = useState('');
  const [order, setOrder] = useState('default');
  const [completedOnly, setCompletedOnly] = useState(false);
  const rows = exam.candidates;
  const completed = rows.filter((row) => row.score && !row.score.pending);
  const matches = sortCandidates(
    (completedOnly ? completed : rows).filter((row) =>
      row.person.name.toLowerCase().includes(term.trim().toLowerCase()),
    ),
    order,
  );
  return (
    <section aria-label="지원자별 비교" className="mt-2">
      <p className="text-cell text-muted">
        {exam.title} · {exam.version ? 'v' + exam.version + ' · ' : ''}최근 제출
        기준
      </p>
      <div className="mt-7 mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="sr-only" aria-live="polite">
          지원자 {matches.length}명
        </h2>
        <div
          role="group"
          aria-label="비교 대상"
          className="inline-flex rounded-panel bg-track p-1"
        >
          {[
            { label: '전체', count: rows.length, completed: false },
            { label: '채점 완료', count: completed.length, completed: true },
          ].map((option) => (
            <button
              type="button"
              key={option.label}
              aria-pressed={option.completed === completedOnly}
              className="label-button min-h-control-sm rounded-control px-3 text-muted hover:text-ink active:bg-line aria-pressed:bg-surface aria-pressed:text-ink aria-pressed:shadow-menu"
              onClick={() => setCompletedOnly(option.completed)}
            >
              {option.label}{' '}
              <span className="text-caption ms-1 tabular-nums">
                {option.count}
              </span>
            </button>
          ))}
        </div>
        <div className="grid w-full min-w-0 grid-cols-[minmax(0,1fr)_auto] gap-2 md:w-auto">
          <TextInput
            type="search"
            aria-label="지원자 이름 검색"
            placeholder="지원자 이름 검색"
            value={term}
            onChange={(event) => setTerm(event.target.value)}
          />
          <Select
            aria-label="정렬 순서"
            value={order}
            onChange={(event) => setOrder(event.target.value)}
          >
            <option value="default">기본 순서</option>
            <option value="name">이름순</option>
            <option value="score">총점 높은 순</option>
            <option value="date">시험일 최신순</option>
          </Select>
        </div>
      </div>
      <div className="rounded-panel border border-line">
        <div
          className={joinClassNames(
            COLUMNS,
            'label-head bg-soft rounded-t-panel border-b border-line py-3 text-body max-lg:hidden',
          )}
        >
          <span>지원자</span>
          <span className="text-center">총점</span>
          <span
            className={joinClassNames(
              SKILL_COLUMNS,
              'items-center text-center',
            )}
          >
            {SKILLS.map((skill) => (
              <span key={skill} className="-mx-1">
                {skill}
              </span>
            ))}
          </span>
          <span className="text-center">시험일</span>
          <span className="w-icon-button text-center">상세</span>
        </div>
        <div className="divide-line-row divide-y">
          {matches.map((row) => (
            <CandidateRow
              key={row.person.id}
              row={row}
              reportHref={
                createApplicantHref(exam.id, row.person.id) +
                '?' +
                query +
                '&from=compare'
              }
            />
          ))}
          {!matches.length && (
            <EmptyState
              title="일치하는 지원자가 없습니다"
              description={
                completedOnly && !completed.length
                  ? '아직 채점이 완료된 지원자가 없습니다.'
                  : '이름을 확인하거나 검색어를 지워 주세요.'
              }
              action={
                <button
                  type="button"
                  className="label-button text-blue-hover"
                  onClick={() => {
                    setTerm('');
                    setCompletedOnly(false);
                  }}
                >
                  필터 초기화
                </button>
              }
            />
          )}
        </div>
      </div>
      <p className="text-caption text-muted mt-3">
        강점은 개인별 최고 득점률, 약점은 최저 득점률을 기록한 역량입니다.
        동점은 함께 표시합니다.
      </p>
    </section>
  );
}

interface CandidateRowProps {
  readonly row: Candidate;
  readonly reportHref: string;
}

interface SkillRatesProps {
  readonly score: CandidateScore;
  readonly profile: SkillProfile;
}

function SkillRates({ score, profile }: SkillRatesProps) {
  return (
    <span
      className={joinClassNames(
        SKILL_COLUMNS,
        'items-center max-lg:col-span-full max-lg:border-t max-lg:border-line-row max-lg:pt-3 max-lg:row-start-2',
      )}
    >
      {SKILLS.map((skill) => {
        const { percent, maxPoints } = score.skills[skill];
        const high = profile.strength.includes(skill);
        const low = profile.weakness.includes(skill);
        return (
          <span
            key={skill}
            className="flex min-w-0 flex-col items-center gap-1.5 text-center"
          >
            <span className="text-caption text-muted lg:sr-only">{skill}</span>
            {percent === null ? (
              <span className="text-caption text-muted">
                {maxPoints ? '보류' : '—'}
              </span>
            ) : (
              <>
                <span
                  className={joinClassNames(
                    'label-field whitespace-nowrap tabular-nums',
                    high ? 'text-pass-ink' : low ? 'text-improve' : 'text-body',
                  )}
                >
                  {formatScore(percent)}
                  <span className="text-caption">%</span>
                </span>
                <span
                  aria-hidden="true"
                  className="block h-(--progress-height) w-full max-w-16 overflow-hidden rounded-control bg-line-row"
                >
                  <span
                    className={joinClassNames(
                      'block h-full rounded-control',
                      high
                        ? 'bg-green'
                        : low
                          ? 'bg-(--improve-mark)'
                          : 'bg-dim',
                    )}
                    style={{ width: percent + '%' }}
                  />
                </span>
              </>
            )}
          </span>
        );
      })}
    </span>
  );
}

function CandidateRow({ row, reportHref }: CandidateRowProps) {
  const [open, setOpen] = useState(false);
  const detailsId = useId();
  const { person, submitted, latest, score } = row;
  const date = submitted?.submittedAt ?? row.finishedOn ?? latest?.startedAt;
  const profile = score && skillProfile(score);
  const hasScores =
    score && SKILLS.some((skill) => score.skills[skill].percent !== null);
  const status =
    row.stage === 'pending'
      ? '판정 보류'
      : row.stage === 'in-progress'
        ? '응시 중'
        : row.stage === 'grading'
          ? '채점 중'
          : row.stage === 'withdrawn'
            ? '동의 철회'
            : '미응시';
  const points = score?.total.points;
  return (
    <article>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={detailsId}
        onClick={() => setOpen((expanded) => !expanded)}
        className={joinClassNames(
          COLUMNS,
          'group min-h-row w-full touch-manipulation text-left hover:bg-row-hover active:bg-blue-selected active:transition-none aria-expanded:bg-soft',
          hasScores ? 'py-4' : 'py-3',
        )}
      >
        <span className="grid min-w-0 gap-1">
          <strong className="title-sub text-ink">{person.name}</strong>
          {submitted && latest?.status === 'in-progress' && (
            <span className="text-caption text-muted">재응시 중</span>
          )}
          {score && score.unmet.length > 0 && (
            <span className="text-caption text-retry-ink">
              필수 조건 미충족
            </span>
          )}
        </span>
        <span className="whitespace-nowrap text-center tabular-nums">
          {points == null ? (
            <span className="text-cell text-muted">{status}</span>
          ) : (
            <>
              <span className="text-caption text-muted lg:sr-only">총점 </span>
              <strong className="number-stat text-ink">
                {formatScore(points)}
              </strong>
              <span className="text-caption ms-0.5 text-muted">점</span>
            </>
          )}
        </span>
        {hasScores && profile && <SkillRates score={score} profile={profile} />}
        <span
          className={joinClassNames(
            'text-caption whitespace-nowrap tabular-nums text-muted max-md:col-span-full md:col-start-3 md:row-start-1 md:text-end lg:col-start-4 lg:text-center',
            !date && 'max-md:hidden',
          )}
        >
          <span className="lg:sr-only">시험일 </span>
          {date ? (
            <time dateTime={date}>
              {localDay(new Date(date)).replaceAll('-', '. ')}
            </time>
          ) : (
            '—'
          )}
        </span>
        <span className="col-start-3 row-start-1 grid size-icon-button place-items-center rounded-control text-muted group-hover:text-ink md:col-start-4 lg:col-start-5">
          <span className="visually-hidden">
            상세 {open ? '접기' : '펼치기'}
          </span>
          <Icon
            icon={IconChevronDown}
            size={18}
            className="motion-safe:transition-transform group-aria-expanded:rotate-180"
          />
        </span>
      </button>
      <div id={detailsId} hidden={!open}>
        {open &&
          (score && (submitted || score.explanations) && profile ? (
            <CandidateDetails
              name={person.name}
              submitted={submitted}
              score={score}
              profile={profile}
              reportHref={reportHref}
            />
          ) : (
            <p className="text-cell border-t border-line p-5 text-muted">
              {row.finishedOn
                ? '제출은 완료되었지만 아직 확정된 점수가 없습니다.'
                : '아직 제출한 답안이 없습니다. 채점이 끝나면 역량별 점수와 풀이 방식을 확인할 수 있습니다.'}
            </p>
          ))}
      </div>
    </article>
  );
}

interface CandidateDetailsProps extends SkillRatesProps {
  readonly name: string;
  readonly submitted?: Attempt;
  readonly reportHref?: string;
}

export function CandidateDetails({
  name,
  submitted,
  reportHref,
  score,
  profile,
}: CandidateDetailsProps) {
  return (
    <div className="grid items-start gap-6 border-t border-line p-4 md:grid-cols-[var(--side)_minmax(0,1fr)] lg:gap-7 lg:p-7">
      <div className="border-line max-md:border-b max-md:pb-5 md:border-r md:pe-6">
        <div className="mb-4 flex items-center gap-2.5">
          <span
            className="grid size-9 shrink-0 place-items-center rounded-round bg-track font-semibold text-body"
            aria-hidden
          >
            {name[0]}
          </span>
          <h3 className="title-section">{name}</h3>
        </div>
        {profile.radar ? (
          <ResultRadar scores={profile.radar} />
        ) : (
          <p className="text-cell text-muted">
            여섯 역량의 점수가 모두 확정되면 그래프가 표시됩니다.
          </p>
        )}
      </div>
      <div className="min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="label-field m-0 flex items-center gap-2 text-ink">
            <Icon icon={IconSparkles} size={18} className="text-green" />
            풀이 방식
          </h4>
          {reportHref && (
            <TextLink href={reportHref}>
              {score.pending ? '보류 검토' : '리포트 보기'} →
            </TextLink>
          )}
        </div>
        <p className="text-reading mt-2 mb-4 whitespace-pre-line">
          {submitted ? describeApproach(submitted) : score.explanations?.설계}
        </p>
        <dl className="grid gap-3 lg:grid-cols-2">
          {SKILLS.map((skill) => {
            const { percent, maxPoints } = score.skills[skill];
            const high = profile.strength.includes(skill);
            const low = profile.weakness.includes(skill);
            return (
              <div
                key={skill}
                className={joinClassNames(
                  'grid grid-cols-[1fr_auto] content-start items-baseline gap-x-2 gap-y-1 rounded-control border px-4 py-3',
                  low
                    ? 'border-(--retry-border) bg-retry-bg'
                    : high
                      ? 'border-pass-border bg-pass-bg'
                      : 'border-line',
                )}
              >
                <dt className="label-field flex flex-wrap items-baseline gap-x-2 text-ink">
                  {skill}
                  {high && (
                    <span className="text-caption text-pass-ink">강점</span>
                  )}
                  {low && (
                    <span className="text-caption text-improve">약점</span>
                  )}
                </dt>
                <dd className="text-caption text-muted">
                  {percent === null ? (
                    maxPoints ? (
                      '판정 보류'
                    ) : (
                      '—'
                    )
                  ) : (
                    <>
                      <strong
                        className={joinClassNames(
                          'title-studio me-1 tabular-nums',
                          low
                            ? 'text-improve'
                            : high
                              ? 'text-pass-ink'
                              : 'text-ink',
                        )}
                      >
                        {formatScore(percent)}
                      </strong>{' '}
                      / 100
                    </>
                  )}
                </dd>
                <dd className="text-cell col-span-2 whitespace-pre-line">
                  {explainSkill(score, skill)}
                </dd>
              </div>
            );
          })}
        </dl>
      </div>
    </div>
  );
}
