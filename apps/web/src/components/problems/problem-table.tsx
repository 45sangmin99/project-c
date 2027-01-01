'use client';

import {
  IconBriefcase,
  IconChevronDown,
  IconChevronRight,
  IconClock,
  IconFilter,
  IconLayoutGrid,
  IconRotate,
  IconSearch,
  IconTable,
  IconX,
} from '@tabler/icons-react';
import Image from 'next/image';
import { PracticeLink } from '@/components/solver/practice/practice-links';
import Link from 'next/link';
import type { PracticeReview } from '@project-c/contracts/practice-review';
import type { CatalogEntry } from '@/lib/practice-catalog';
import { useGuestView } from '../account/guest-view';
import { practiceStates } from '../solver/practice-record';
import { useEffect, useState } from 'react';
import { bestPracticeRanks } from '@project-c/contracts';
import type { z } from 'zod';
import { api } from '../solver/practice/api';
import { AttemptStatus, type AttemptState } from '../attempt/attempt-status';
import { ButtonLink } from '../ui/button';
import { Icon } from '../ui/icon';
import { EmptyState } from '../ui/layout';
import styles from './problem-list.module.css';
import { useProblemView } from './problem-view';
import { practiceExams } from './practice-exams';

const PROGRESS_OPTIONS = [
  { value: 'not-started', label: '응시 전' },
  { value: 'ongoing', label: '풀이 중' },
  { value: 'completed', label: '완료' },
] as const;

const TIME_OPTIONS = [
  { value: '60', label: '60분 이하' },
  { value: '120', label: '120분 이하' },
  { value: '180', label: '180분 이하' },
] as const;

type Progress = (typeof PROGRESS_OPTIONS)[number]['value'];
type TimeLimit = (typeof TIME_OPTIONS)[number]['value'];

const SORT_OPTIONS = [
  '등록순',
  '제한 시간 짧은 순',
  '제한 시간 긴 순',
] as const;
type Sort = (typeof SORT_OPTIONS)[number];

function compareTime(a: number | null, b: number | null, sort: Sort): number {
  if (sort === '등록순' || a === b) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return sort === '제한 시간 짧은 순' ? a - b : b - a;
}

/** 준비부터 채점까지의 상태는 목록에서 모두 “풀이 중”으로 거른다. */
function toProgress(state: AttemptState): Progress {
  return state === 'not-started' || state === 'completed' ? state : 'ongoing';
}

type BestRanks = z.infer<typeof bestPracticeRanks>;
const GROUPS = [
  { id: 'company', label: '기업 과제' },
  { id: 'sphinx', label: 'Sphinx 과제' },
] as const;

interface ProblemTableProps {
  readonly group: 'company' | 'sphinx';
  readonly counts: Readonly<Record<'company' | 'sphinx', number>>;
  readonly query: string;
  readonly problems: readonly CatalogEntry[];
}

export function ProblemTable({
  problems,
  query,
  group,
  counts,
}: ProblemTableProps) {
  const groupHref = group === 'sphinx' ? '/problems?group=sphinx' : '/problems';
  const guest = useGuestView();
  const { view, setView } = useProblemView();
  const [ranks, setRanks] = useState<BestRanks>({});
  const [states, setStates] = useState<Record<string, AttemptState>>({});
  useEffect(() => {
    if (guest) return;
    let pending: AbortController | undefined;
    function refresh() {
      pending?.abort();
      const controller = new AbortController();
      pending = controller;
      void api(
        '/best-ranks',
        bestPracticeRanks,
        undefined,
        undefined,
        controller.signal,
      )
        .then((data) => {
          if (!controller.signal.aborted) setRanks(data);
        })
        .catch(() => {
          if (!controller.signal.aborted) setRanks({});
        });
      void practiceStates(problems.map(({ id }) => id)).then((current) => {
        for (const { id, hasFollowUp } of problems) {
          if (!hasFollowUp && current[id] === 'submitted')
            current[id] = 'completed';
        }
        setStates(current);
      });
    }
    refresh();
    window.addEventListener('pageshow', refresh);
    return () => {
      pending?.abort();
      window.removeEventListener('pageshow', refresh);
    };
  }, [guest, problems]);
  const [audience, setAudience] = useState<PracticeReview['audience'] | null>(
    null,
  );
  const audiences = [
    ...new Set(problems.map((problem) => problem.audience)),
  ].map((value) => ({ value, label: value }));
  const [basis, setBasis] = useState<PracticeReview['basis'] | null>(null);
  const sources = [...new Set(problems.map((problem) => problem.basis))].map(
    (value) => ({ value, label: value }),
  );
  const [job, setJob] = useState<string | null>(null);
  const jobs = [...new Set(problems.map((problem) => problem.job))].map(
    (value) => ({ value, label: value }),
  );
  const [progress, setProgress] = useState<Progress | null>(null);
  const [timeLimit, setTimeLimit] = useState<TimeLimit | null>(null);
  const [sort, setSort] = useState<Sort>('등록순');
  const hasTimed = problems.some(
    (problem) => problem.timeLimitMinutes !== null,
  );
  const hasRanks = Object.keys(ranks).length > 0;

  const hasFilter =
    audience !== null ||
    basis !== null ||
    job !== null ||
    progress !== null ||
    timeLimit !== null;
  const visibleProblems = problems
    .map((problem) => {
      const state = states[problem.id] ?? problem.state;
      const best = ranks[problem.id];
      return {
        ...problem,
        state: state === 'not-started' && best ? ('completed' as const) : state,
        best,
      };
    })
    .filter(
      (problem) =>
        (audience === null || problem.audience === audience) &&
        (basis === null || problem.basis === basis) &&
        (job === null || job === problem.job) &&
        (progress === null || toProgress(problem.state) === progress) &&
        (timeLimit === null ||
          (problem.timeLimitMinutes !== null &&
            problem.timeLimitMinutes <= Number(timeLimit))),
    )
    .sort((a, b) => compareTime(a.timeLimitMinutes, b.timeLimitMinutes, sort));

  function resetFilters(): void {
    setAudience(null);
    setBasis(null);
    setJob(null);
    setProgress(null);
    setTimeLimit(null);
  }

  return (
    <>
      <div className={styles.heading}>
        <h1 id="problem-list-title" className="visually-hidden">
          문제 목록
        </h1>
        <nav aria-label="과제 구분" className={styles.groups}>
          {GROUPS.map(({ id, label }) => (
            <Link
              key={id}
              href={{
                pathname: '/problems',
                query: {
                  ...(id === 'sphinx' ? { group: id } : {}),
                  ...(query ? { q: query } : {}),
                },
              }}
              scroll={false}
              aria-current={group === id ? 'page' : undefined}
            >
              {label}
              <span>{counts[id].toLocaleString('ko-KR')}</span>
            </Link>
          ))}
        </nav>
        {hasFilter && (
          <span role="status">조건에 맞는 문제 {visibleProblems.length}개</span>
        )}
        {query && (
          <Link
            href={groupHref}
            className={styles.query}
            aria-label="검색어 지우기"
          >
            <span>“{query}”</span>
            <Icon icon={IconX} size={14} />
          </Link>
        )}
        <form className={styles.search} role="search" action="/problems">
          {group === 'sphinx' && (
            <input type="hidden" name="group" value={group} />
          )}
          <input
            type="search"
            name="q"
            defaultValue={query}
            aria-label="문제 검색"
            placeholder="문제명, 기업명, 키워드 검색"
          />
          <button type="submit" aria-label="검색">
            <Icon icon={IconSearch} size={19} />
          </button>
        </form>
      </div>
      {problems.length > 0 && (
        <div className={styles.toolbar}>
          <div className={styles.filters} role="group" aria-label="문제 필터">
            <Icon icon={IconFilter} size={18} className={styles.funnel} />
            <Filter
              label="대상"
              options={audiences}
              value={audience}
              onChange={setAudience}
            />
            <Filter label="직무" options={jobs} value={job} onChange={setJob} />
            <Filter
              label="출처"
              options={sources}
              value={basis}
              onChange={setBasis}
            />
            <Filter
              label="상태"
              options={PROGRESS_OPTIONS}
              value={progress}
              onChange={setProgress}
            />
            {hasTimed && (
              <Filter
                label="제한 시간"
                options={TIME_OPTIONS}
                value={timeLimit}
                onChange={setTimeLimit}
              />
            )}
            {hasFilter && (
              <button
                type="button"
                className={styles.reset}
                onClick={resetFilters}
                aria-label="필터 초기화"
              >
                <Icon icon={IconRotate} size={15} /> 초기화
              </button>
            )}
          </div>
          <div className={styles.displayOptions}>
            {hasTimed && (
              <label className={styles.sort}>
                정렬 기준
                <span className={styles.choice}>
                  {sort} <Icon icon={IconChevronDown} size={15} />
                  <select
                    aria-label="정렬"
                    value={sort}
                    onChange={(event) =>
                      setSort(
                        SORT_OPTIONS.find(
                          (label) => label === event.target.value,
                        ) ?? '등록순',
                      )
                    }
                  >
                    {SORT_OPTIONS.map((label) => (
                      <option key={label}>{label}</option>
                    ))}
                  </select>
                </span>
              </label>
            )}
            <div
              className={styles.viewToggle}
              role="group"
              aria-label="문제 보기 방식"
            >
              <button
                type="button"
                aria-label="표 보기"
                title="표 보기"
                aria-pressed={view === 'table'}
                onClick={() => setView('table')}
              >
                <Icon icon={IconTable} />
              </button>
              <button
                type="button"
                aria-label="그리드 보기"
                title="그리드 보기"
                aria-pressed={view === 'grid'}
                onClick={() => setView('grid')}
              >
                <Icon icon={IconLayoutGrid} />
              </button>
            </div>
          </div>
        </div>
      )}
      {!problems.length ? (
        <EmptyState
          title={query ? '검색 결과가 없어요' : '아직 공개된 과제가 없어요'}
          description={
            query
              ? '검색어를 지우거나 다른 탭을 확인해 보세요.'
              : '새 과제가 공개되면 이곳에 표시돼요.'
          }
          action={
            query ? (
              <ButtonLink href={groupHref}>검색어 지우기</ButtonLink>
            ) : (
              <ButtonLink
                href={
                  group === 'sphinx' ? '/problems' : '/problems?group=sphinx'
                }
              >
                {group === 'sphinx' ? '기업 과제 보기' : 'Sphinx 과제 보기'}
              </ButtonLink>
            )
          }
        />
      ) : !visibleProblems.length ? (
        <EmptyState
          title="조건에 맞는 문제가 없어요"
          description="필터를 바꾸거나 초기화해 보세요."
        />
      ) : view === 'grid' ? (
        <ul className={styles.grid} aria-labelledby="problem-list-title">
          {visibleProblems.map((problem) => (
            <ProblemCard key={problem.id} problem={problem} />
          ))}
        </ul>
      ) : (
        <table className={styles.table}>
          <caption className="visually-hidden">문제 목록</caption>
          <thead>
            <tr>
              <th scope="col" className={styles.status}>
                상태
              </th>
              <th scope="col">문제</th>
              <th scope="col" className={styles.company}>
                출제처
              </th>
              <th scope="col" className={styles.job}>
                직무
              </th>
              {hasRanks && (
                <th scope="col" className={styles.rank}>
                  최고 순위
                </th>
              )}
              <th scope="col" className={styles.arrow}>
                <span className="visually-hidden">상세 보기</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {visibleProblems.map((problem) => (
              <ProblemRow
                key={problem.id}
                problem={problem}
                hasRanks={hasRanks}
              />
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}

interface FilterProps<Value extends string> {
  readonly label: string;
  readonly options: readonly {
    readonly value: Value;
    readonly label: string;
  }[];
  readonly value: Value | null;
  readonly onChange: (value: Value | null) => void;
}

/** 선택한 필터는 값을 바꾸는 영역과 해제 버튼이 서로 겹치지 않게 둔다. */
function Filter<Value extends string>({
  label,
  options,
  value,
  onChange,
}: FilterProps<Value>) {
  const selected = options.find((item) => item.value === value);
  return (
    <div className={styles.filter} data-selected={!!selected}>
      <label className={styles.choice}>
        <span>{selected?.label ?? label}</span>
        {!selected && <Icon icon={IconChevronDown} size={14} />}
        <select
          aria-label={label}
          value={value ?? ''}
          onChange={(event) =>
            onChange(
              options.find((item) => item.value === event.target.value)
                ?.value ?? null,
            )
          }
        >
          <option value="">전체 {label}</option>
          {options.map((item) => (
            <option key={item.value} value={item.value}>
              {item.label}
            </option>
          ))}
        </select>
      </label>
      {selected && (
        <button
          type="button"
          aria-label={`${label} ${selected.label} 필터 해제`}
          onClick={() => onChange(null)}
        >
          <Icon icon={IconX} size={14} />
        </button>
      )}
    </div>
  );
}

interface ProblemProps {
  readonly problem: Omit<CatalogEntry, 'state'> & {
    readonly state: AttemptState;
    readonly best?: BestRanks[string];
  };
}

interface ProblemRowProps extends ProblemProps {
  readonly hasRanks: boolean;
}

function PublicationDetails({ problem: { publication } }: ProblemProps) {
  return (
    <>
      {publication?.workspace && <span>개인 실습</span>}
      {publication?.ratingCount ? (
        <span>
          {publication.number}판 평점 {publication.averageRating} (
          {publication.ratingCount}개)
        </span>
      ) : null}
    </>
  );
}

const COMPANY_LOGOS = new Map([
  ['무신사', 'musinsa.png'],
  ['토스', 'toss.png'],
  ['위시켓 AIDP', 'wishket.svg'],
  ['오픈서베이', 'opensurvey.svg'],
  ['아티너스', 'artinus.svg'],
  ['Post-Math', 'postmath.svg'],
  ['빌리지베이비', 'villagebaby.png'],
  ['로보코 · OfficeAgent', 'roboco.svg'],
  ['Supalead', 'supalead.svg'],
  ['올라핀테크', 'allra.svg'],
]);

const SHORT_TITLES = new Map([
  ['toss-scheduling', '6인 회의 일정 조율'],
  ['wishket-unicommerce', '쇼핑몰 운영 AI 에이전트'],
  ['opensurvey-list', '제휴·오베이 설문 통합'],
  ['artinus-ocr', '사진 속 문자 인식'],
  ['postmath-meetup', '모임 참가 신청 API'],
  ['babybilly-service', '육아 앱 신규 기능 개발'],
  ['officeagent-documents', '문서 질의응답 API'],
  ['officeagent-migration', 'OfficeAgent 배포 설계'],
  ['supalead-tracking', '광고 유입과 행동 추적'],
  ['allra-basket', '장바구니 주문과 결제'],
]);

// 제한 시간이 공개되지 않은 과제의 연습용 예상 시간이다. 응시 타이머에는 쓰지 않는다.
const ESTIMATED_MINUTES = new Map([
  ['toss-scheduling', 45],
  ['wishket-unicommerce', 60],
  ['opensurvey-list', 60],
  ['artinus-ocr', 30],
  ['postmath-meetup', 75],
  ['babybilly-service', 90],
  ['officeagent-migration', 90],
  ['allra-basket', 75],
]);

function Issuer({ problem }: ProblemProps) {
  const { client, basis } = problem;
  const logo =
    basis === '기업 공개 과제' ? COMPANY_LOGOS.get(client) : undefined;
  return (
    <span className={styles.issuer} title={client}>
      {logo && (
        <Image
          src={`/companies/${logo}`}
          alt=""
          width={48}
          height={32}
          unoptimized
          className={styles.issuerLogo}
        />
      )}
      <span>
        {client}
        {basis !== '기업 공개 과제' && <small>{basis}</small>}
      </span>
    </span>
  );
}

function ProblemCover({ problem }: ProblemProps) {
  const { client, basis } = problem;
  if (basis !== '기업 공개 과제') {
    return <Icon icon={IconBriefcase} size={40} />;
  }
  const logo = COMPANY_LOGOS.get(client);
  if (!logo) {
    return <strong>{client}</strong>;
  }
  return (
    <Image
      src={`/companies/${logo}`}
      alt=""
      width={112}
      height={36}
      unoptimized
      className={styles.companyLogo}
    />
  );
}

function ProblemCard({ problem }: ProblemProps) {
  const { id, client, job, title, timeLimitMinutes, best } = problem;
  const duration =
    timeLimitMinutes !== null
      ? `${timeLimitMinutes}분`
      : practiceExams.get(id)?.duration;
  const time =
    duration?.match(/\d+(?:시간|분)/)?.[0] ??
    duration ??
    `예상 ${ESTIMATED_MINUTES.get(id) ?? 60}분`;
  return (
    <li className={styles.card}>
      <div className={styles.cover}>
        <ProblemCover problem={problem} />
        {problem.state !== 'not-started' && (
          <div className={styles.status} data-state={problem.state}>
            <AttemptStatus state={problem.state} />
          </div>
        )}
      </div>
      <div className={styles.cardBody}>
        <PracticeLink
          href={`/problems/${id}`}
          className={styles.link}
          title={title}
          aria-label={title}
        >
          <span>{SHORT_TITLES.get(id) ?? title}</span>
        </PracticeLink>
        <div className={styles.cardMeta} title={`${client} · ${job}`}>
          {client} · {job}
        </div>
        <div className={styles.details}>
          <PublicationDetails problem={problem} />
          {best && (
            <span>
              최고 {best.rank.toLocaleString('ko-KR')}등 /{' '}
              {best.participants.toLocaleString('ko-KR')}명
            </span>
          )}
        </div>
      </div>
      <div className={styles.cardFooter}>
        <span title={duration}>
          <Icon icon={IconClock} size={15} /> {time}
        </span>
        {problem.basis !== '기업 공개 과제' && <span>{problem.basis}</span>}
      </div>
    </li>
  );
}

/** 행 전체를 하나의 링크로 열고 키보드 초점도 같은 범위로 표시한다. */
function ProblemRow({ problem, hasRanks }: ProblemRowProps) {
  const href = `/problems/${problem.id}`;
  const { job, timeLimitMinutes, best, state } = problem;
  return (
    <tr className={styles.row}>
      <td className={styles.status} data-state={state}>
        <AttemptStatus state={state} />
      </td>
      <td className={styles.problem}>
        <span className={styles.mobileClient}>
          <Issuer problem={problem} />
        </span>
        <PracticeLink
          href={href}
          className={styles.link}
          title={problem.request}
        >
          <span>{problem.title}</span>
        </PracticeLink>
        <div className={styles.details}>
          {problem.difficulty && (
            <span data-level={problem.difficulty}>{problem.difficulty}</span>
          )}
          <span>{problem.audience}</span>
          <span className={styles.mobileJob}>{job}</span>
          {timeLimitMinutes !== null && (
            <span>
              <Icon icon={IconClock} size={13} /> 제한 시간 {timeLimitMinutes}분
            </span>
          )}
          <PublicationDetails problem={problem} />
        </div>
      </td>
      <td className={styles.company}>
        <Issuer problem={problem} />
      </td>
      <td className={styles.job}>{job}</td>
      {hasRanks && (
        <td className={styles.rank}>
          {best ? (
            <span aria-label={`${best.participants}명 중 ${best.rank}등`}>
              <strong>{best.rank.toLocaleString('ko-KR')}등</strong>
              <small> / {best.participants.toLocaleString('ko-KR')}명</small>
            </span>
          ) : (
            <span className={styles.noRank} aria-label="순위 없음">
              —
            </span>
          )}
        </td>
      )}
      <td className={styles.arrow}>
        <Icon icon={IconChevronRight} size={17} />
      </td>
    </tr>
  );
}
