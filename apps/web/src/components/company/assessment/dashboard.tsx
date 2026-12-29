'use client';

import {
  IconChevronDown,
  IconChevronUp,
  IconPlus,
  IconArrowRight,
  IconChartBar,
} from '@tabler/icons-react';
import type { AssessmentData } from '@project-c/contracts';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useMemo, useState } from 'react';
import { ButtonLink, TextLink } from '../../ui/button';
import { Select, TextInput } from '../../ui/fields';
import { Icon } from '../../ui/icon';
import { EmptyState } from '../../ui/layout';
import { createApplicantHref } from '../applicant-result';
import { assessmentRow, type CompanyListRow } from './company-list';
import { RECORDING_ANCHOR } from '../../proctoring/recording-anchor';
import { useWorkspace } from './use-workspace';

const STAGES = [
  { id: 'completed', label: '채점 완료', color: 'bg-green' },
  { id: 'pending', label: '판정 보류', color: 'bg-(--ongoing)' },
  { id: 'grading', label: '채점 중', color: 'bg-(--head-ink)' },
  { id: 'in-progress', label: '응시 중', color: 'bg-blue' },
  { id: 'invited', label: '초대됨', color: 'bg-divider' },
  { id: 'withdrawn', label: '동의 철회', color: 'bg-red' },
] as const;
const SECTIONS = [
  { id: 'open', label: '진행 중' },
  { id: 'draft', label: '초안' },
  { id: 'closed', label: '종료' },
] as const;

function formatDate(value: string): string {
  return value ? value.replaceAll('-', '. ') : '미정';
}

function CopyInvitation({
  token,
  name,
}: {
  readonly token: string;
  readonly name: string;
}) {
  const [label, setLabel] = useState('응시 링크 복사');
  const href = '/invite/' + encodeURIComponent(token);
  async function copy() {
    try {
      await navigator.clipboard.writeText(
        new URL(href, window.location.origin).href,
      );
      setLabel('복사 완료');
    } catch {
      setLabel('링크 선택');
    }
  }
  if (label === '링크 선택') {
    return (
      <TextInput
        readOnly
        aria-label={name + ' 응시 주소'}
        value={new URL(href, window.location.origin).href}
        onFocus={(event) => event.target.select()}
      />
    );
  }
  return (
    <button
      type="button"
      className="label-button text-blue-hover"
      aria-label={name + ' ' + label}
      onClick={() => void copy()}
    >
      {label}
    </button>
  );
}

function Applicants({
  exam,
  canProctor,
  stage,
  invites,
  query,
  onReset,
}: {
  readonly exam: CompanyListRow;
  readonly canProctor: boolean;
  readonly stage: string;
  readonly invites?: AssessmentData['invites'];
  readonly query: string;
  readonly onReset: () => void;
}) {
  const filtered = STAGES.find((item) => item.id === stage);
  const params = new URLSearchParams(query);
  params.set('exam', exam.id);
  const back = params.toString();
  const rows = exam.candidates.filter(
    (row) => !filtered || filtered.id === row.stage,
  );
  return (
    <div className="bg-soft rounded-panel p-4 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <h3 className="title-sub">
            {filtered?.label ?? '전체 지원자'} {rows.length}명
          </h3>
          {filtered && (
            <button
              type="button"
              onClick={onReset}
              className="label-button text-blue-hover"
            >
              전체 보기
            </button>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-4">
          {canProctor && exam.isProctored && exam.candidates.length > 0 && (
            <TextLink href={`/company/exams/${exam.id}/monitor`}>
              응시 현황 보기
            </TextLink>
          )}
          <TextLink href={`/company/exams/${exam.id}/compare?${back}`}>
            <Icon icon={IconChartBar} size={16} />
            지원자 역량 비교
          </TextLink>
        </div>
      </div>
      {exam.idealCandidate && (
        <p className="text-cell text-muted mt-2">{exam.idealCandidate}</p>
      )}
      <div className="mt-4 divide-y divide-line border-y border-line">
        {rows.map(
          ({
            person,
            stage: state,
            submitted,
            finishedOn,
            score: summary,
            inviteToken,
          }) => {
            const status = STAGES.find((item) => item.id === state);
            const resume = state === 'in-progress';
            const token = invites?.[person.id] ?? inviteToken;
            const withdrawn = state === 'withdrawn';
            const recorded = state !== 'invited' && !withdrawn;
            const scored = !withdrawn && (submitted || finishedOn);
            const href = createApplicantHref(exam.id, person.id) + '?' + back;
            return (
              <div
                key={person.id}
                className="grid items-center gap-3 py-3 md:grid-cols-[minmax(0,1fr)_auto]"
              >
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                  <strong className="text-ink">{person.name}</strong>
                  <span className="text-caption inline-flex items-center gap-1.5 text-body">
                    <span
                      aria-hidden
                      className={`size-2 rounded-round ${status?.color}`}
                    />
                    {status?.label}
                  </span>
                  {summary && summary.total.points !== null && (
                    <span className="label-field tabular-nums">
                      {resume ? '직전 ' : ''}
                      {summary.total.points.toFixed(1)}점
                    </span>
                  )}
                  {summary && summary.unmet.length > 0 && (
                    <span className="text-caption rounded-control bg-retry-bg px-2 py-1 text-retry-ink">
                      {resume ? '직전 ' : ''}필수 조건 미충족
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-4">
                  {token && state === 'invited' && exam.status === 'open' && (
                    <CopyInvitation name={person.name} token={token} />
                  )}
                  {canProctor && exam.isProctored && recorded && (
                    <TextLink href={href + '#' + RECORDING_ANCHOR}>
                      감독 기록 확인
                    </TextLink>
                  )}
                  {!invites && (resume || exam.status === 'open') && (
                    <TextLink href={`/trial/${exam.id}/${person.id}?${back}`}>
                      {resume
                        ? '이어서 풀기'
                        : scored
                          ? '다시 응시'
                          : '모의 응시'}
                    </TextLink>
                  )}
                  {scored && (
                    <ButtonLink size="small" href={href}>
                      {summary?.pending ? '보류 검토' : '리포트 보기'}
                      <Icon icon={IconArrowRight} size={16} />
                    </ButtonLink>
                  )}
                </div>
              </div>
            );
          },
        )}
        {rows.length === 0 && (
          <p className="py-4 text-muted">현재 상태의 지원자가 없습니다.</p>
        )}
      </div>
    </div>
  );
}

interface DashboardProps {
  readonly server?: AssessmentData;
  readonly standardExams?: readonly CompanyListRow[];
  readonly companyName?: string;
  readonly today?: string;
  readonly canProctor?: boolean;
}
export function AssessmentDashboard({
  server,
  standardExams = [],
  companyName,
  today,
  canProctor,
}: DashboardProps) {
  const { workspace, error } = useWorkspace(server);
  const router = useRouter();
  const params = useSearchParams();
  // 주소 반영은 지연될 수 있어 입력 중인 한글은 별도 상태로 유지한다.
  const [q, setQuery] = useState(params.get('q') ?? '');
  const role = params.get('role') ?? '';
  const stage = params.get('stage') ?? '';
  const tab =
    SECTIONS.find((section) => section.id === params.get('tab'))?.id ?? 'open';
  const assessments = useMemo(
    () => [
      ...(workspace?.assessments.map((exam) =>
        assessmentRow(workspace, exam, {
          today,
          withdrawn: server?.withdrawn,
        }),
      ) ?? []),
      ...standardExams,
    ],
    [workspace, today, standardExams, server?.withdrawn],
  );
  const filtered = assessments.filter(
    (exam) =>
      exam.status === tab &&
      (!role || role === exam.jobRole) &&
      [exam.title, exam.jobRole, exam.problemTitle]
        .join(' ')
        .toLowerCase()
        .includes(q.trim().toLowerCase()),
  );
  const selected = params.get('exam') ?? filtered[0]?.id;
  function change(values: Record<string, string>) {
    if ('q' in values) {
      setQuery(values.q);
    }
    const next = new URLSearchParams(window.location.search);
    for (const [key, value] of Object.entries(values)) {
      if (value) {
        next.set(key, value);
      } else {
        next.delete(key);
      }
    }
    window.history.replaceState(
      null,
      '',
      next.size ? '?' + next.toString() : location.pathname,
    );
  }
  return (
    <main className="container pt-8 pb-18">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="title-page">평가 관리</h1>
          <p className="text-cell text-muted mt-1">
            {server
              ? companyName
              : '팀 테스트용 · 평가와 응시 기록은 이 브라우저에만 저장됩니다.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-4">
          {server && (
            <button
              type="button"
              className="label-button text-muted"
              onClick={() => router.refresh()}
            >
              새로고침
            </button>
          )}
          <ButtonLink
            href={
              server ? '/company/exams/new' : '/company/exams/new?mode=trial'
            }
            variant="primary"
          >
            <Icon icon={IconPlus} />새 평가
          </ButtonLink>
        </div>
      </div>
      {error && (
        <p role="alert" className="mt-4 text-red">
          {error}
        </p>
      )}
      {!workspace ? (
        !error && (
          <p role="status" className="mt-8 text-muted">
            평가를 불러오는 중입니다.
          </p>
        )
      ) : (
        <>
          <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-b border-line pb-4">
            <div className="flex items-center gap-1">
              {SECTIONS.map(({ id, label }) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={id === tab}
                  onClick={() => change({ tab: id, exam: '', stage: '' })}
                  className="label-button rounded-control px-3 py-2 text-muted hover:bg-soft aria-pressed:bg-blue-bg aria-pressed:text-blue-hover"
                >
                  {label}{' '}
                  {assessments.filter((exam) => exam.status === id).length}
                </button>
              ))}
            </div>
            <div className="grid w-full grid-cols-[minmax(0,1fr)_minmax(0,0.75fr)] gap-2 md:w-auto">
              <TextInput
                type="search"
                aria-label="평가명 검색"
                placeholder="평가명 또는 직무 검색"
                value={q}
                onChange={(event) =>
                  change({ q: event.target.value, exam: '', stage: '' })
                }
              />
              <Select
                aria-label="직무 필터"
                value={role}
                onChange={(event) =>
                  change({ role: event.target.value, exam: '', stage: '' })
                }
              >
                <option value="">전체 직무</option>
                {[
                  ...new Set(
                    assessments.map((item) => item.jobRole).filter(Boolean),
                  ),
                ].map((item) => (
                  <option key={item}>{item}</option>
                ))}
              </Select>
            </div>
          </div>
          <div className="hidden grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-center gap-6 py-3 text-muted lg:grid">
            <span className="label-field">평가명</span>
            <div className="flex flex-wrap gap-3">
              {STAGES.map(({ id, label, color }) => (
                <span
                  className="text-caption inline-flex items-center gap-1"
                  key={id}
                >
                  <span
                    aria-hidden
                    className={`size-2 rounded-round ${color}`}
                  />
                  {label}
                </span>
              ))}
            </div>
            <span className="label-field w-40 text-end">
              최근 활동 / 마감일
            </span>
          </div>
          {filtered.map((exam) => {
            const expanded = exam.id === selected && exam.status !== 'draft';
            const states = exam.candidates.map((candidate) => candidate.stage);
            const toggle = () =>
              change({ exam: expanded ? 'none' : exam.id, stage: '' });
            const title = (
              <>
                <span className="title-sub text-ink">
                  {exam.title || exam.jobRole || '제목 없는 평가'}
                </span>
                {exam.id.startsWith('sample-') && (
                  <span className="text-caption rounded-control bg-track px-2 py-1 text-muted">
                    예시
                  </span>
                )}
                {exam.version && (
                  <span className="text-caption text-muted">
                    v{exam.version}
                  </span>
                )}
                {exam.isProctored && (
                  <span className="text-caption text-muted">감독 시험</span>
                )}
              </>
            );
            return (
              <section
                key={exam.id}
                id={exam.id}
                className="border-t border-line pb-4"
              >
                <div className="grid items-center gap-3 pt-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] lg:gap-6">
                  <div>
                    {exam.status === 'draft' ? (
                      <Link
                        className="inline-flex flex-wrap items-center gap-2"
                        href={`/company/exams/${exam.id}/edit`}
                      >
                        {title}
                      </Link>
                    ) : (
                      <button
                        type="button"
                        onClick={toggle}
                        aria-expanded={expanded}
                        className="inline-flex flex-wrap items-center gap-2 text-left"
                      >
                        {title}
                        <Icon
                          icon={expanded ? IconChevronUp : IconChevronDown}
                          size={16}
                        />
                      </button>
                    )}
                    <p className="mt-1 text-cell text-muted">
                      {exam.jobRole || exam.problemTitle || '직무 미정'} ·{' '}
                      {exam.problemCount}문제 · {exam.timeLimitMinutes}분 ·{' '}
                      {exam.candidates.length}명
                    </p>
                  </div>
                  {exam.status === 'draft' ? (
                    <TextLink href={`/company/exams/${exam.id}/edit`}>
                      {exam.step}단계부터 이어서 작성 →
                    </TextLink>
                  ) : (
                    <div className="flex flex-wrap items-center gap-1">
                      {STAGES.map(({ id, label, color }) => {
                        const count = states.filter(
                          (state) => state === id,
                        ).length;
                        if (!count) {
                          return null;
                        }
                        return (
                          <button
                            type="button"
                            key={id}
                            aria-label={`${label} ${count}명`}
                            title={`${label} ${count}명`}
                            aria-pressed={expanded && stage === id}
                            className="min-w-10 rounded-control hover:bg-soft aria-pressed:bg-blue-bg"
                            style={{ flexGrow: count, flexBasis: 0 }}
                            onClick={() =>
                              change({
                                exam: exam.id,
                                stage: expanded && stage === id ? '' : id,
                              })
                            }
                          >
                            <span
                              className={`block h-2 rounded-small ${color}`}
                            />
                            <span className="text-caption mt-1 inline-block">
                              <span className="lg:hidden">{label} </span>
                              {count}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                  <div className="flex flex-wrap gap-x-3 text-cell text-muted lg:grid lg:w-40 lg:justify-items-end">
                    <span>
                      {exam.lastActivity ? formatDate(exam.lastActivity) : '—'}
                    </span>
                    <span>마감 {formatDate(exam.deadline)}</span>
                  </div>
                </div>
                {expanded && (
                  <div className="mt-4">
                    <Applicants
                      exam={exam}
                      canProctor={!!canProctor}
                      invites={server?.invites}
                      stage={stage}
                      query={params.toString()}
                      onReset={() => change({ stage: '' })}
                    />
                  </div>
                )}
              </section>
            );
          })}
          {!filtered.length && (
            <EmptyState
              title="표시할 평가가 없습니다"
              description="평가 상태와 검색 조건을 확인해 주세요."
              action={
                q || role ? (
                  <button
                    type="button"
                    className="text-blue-hover"
                    onClick={() =>
                      change({ q: '', role: '', stage: '', exam: '' })
                    }
                  >
                    검색 조건 초기화
                  </button>
                ) : null
              }
            />
          )}
        </>
      )}
      <p className="text-caption text-muted mt-5 border-t border-line pt-4">
        {server
          ? '평가 발행 후 지원자별 응시 링크를 복사해 전달하세요. 이메일은 자동 발송되지 않습니다.'
          : '모의 초대는 메일을 발송하지 않습니다. 검증용 가명과 공개 가능한 자료만 사용해 주세요.'}
      </p>
    </main>
  );
}
