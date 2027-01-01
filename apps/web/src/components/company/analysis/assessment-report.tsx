'use client';

import {
  type Assessment,
  type Attempt,
  type CriterionResult,
  type Trace,
} from '@project-c/contracts';
import {
  IconAlertTriangle,
  IconCircleCheck,
  IconClock,
  IconListTree,
} from '@tabler/icons-react';
import { useRef, useState } from 'react';
import { Button, TextButton } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import { Icon } from '@/components/ui/icon';
import { BackLink, EmptyState, MetaLine } from '@/components/ui/layout';
import { Tabs } from '@/components/ui/tabs';
import { scoreAssessment, type AssessmentScore } from '../assessment/scoring';
import { formatElapsed } from './analysis';
import { CriterionReview } from './criterion-review';
import { InterviewGuide, Profile } from './report-findings';
import { GATE_NAMES, ScoreOverview, type ScoreFilter } from './score-overview';
import { TracePanel } from './trace-panel';

interface AssessmentReportProps {
  readonly assessment: Assessment;
  readonly attempt: Attempt;
  readonly backHref: string;
  readonly backLabel: string;
  readonly onReview: (results: CriterionResult[]) => boolean | Promise<boolean>;
}

const REPORT_TABS = [
  { value: 'overview', label: '평가 요약' },
  { value: 'criteria', label: '채점 근거' },
  { value: 'guide', label: '면접 가이드' },
] as const;
type ReportTab = (typeof REPORT_TABS)[number]['value'];

function filterCriteria(score: AssessmentScore, filter: ScoreFilter) {
  switch (filter) {
    case 'all':
      return { label: '전체', items: score.items };
    case 'pending':
      return {
        label: '보류',
        items: score.items.filter((item) => item.points === null),
      };
    case 'unmet':
      return { label: '필수 미충족', items: score.unmet };
    case 'quality':
    case 'functional':
      return {
        label: GATE_NAMES[filter],
        items: score.items.filter((item) => item.criterion.gate === filter),
      };
    default:
      return {
        label: filter,
        items: score.items.filter((item) => item.criterion.skill === filter),
      };
  }
}

export function AssessmentReport({
  assessment,
  attempt,
  backHref,
  backLabel,
  onReview,
}: AssessmentReportProps) {
  const [tab, setTab] = useState<ReportTab>('overview');
  const [filter, setFilter] = useState<ScoreFilter>('all');
  const [trace, setTrace] = useState<Trace | null>(null);
  const [guideId, setGuideId] = useState<string>();
  const [reviewed, setReviewed] = useState('');
  const detailsRef = useRef<HTMLDivElement>(null);
  const applicant = assessment.applicants.find(
    (person) => person.id === attempt.applicantId,
  );
  const isWaiting =
    attempt.status === 'grading' || attempt.status === 'in-progress';
  if (
    !applicant ||
    assessment.id !== attempt.assessmentId ||
    assessment.version !== attempt.assessmentVersion ||
    isWaiting
  ) {
    return (
      <main className="container py-8">
        <BackLink href={backHref}>{backLabel}</BackLink>
        <EmptyState
          title="아직 볼 수 있는 결과가 없습니다"
          description={
            isWaiting
              ? '응시와 채점이 끝나면 결과를 확인할 수 있습니다.'
              : '응시 당시 평가 버전과 지원자를 확인해 주세요.'
          }
        />
      </main>
    );
  }
  const score = scoreAssessment(assessment, attempt.results);
  const context = {
    assessment,
    problems: assessment.problems,
    attempt,
    onOpen: setTrace,
    items: score.items,
  };
  const criteria = filterCriteria(score, filter);
  const pending = filterCriteria(score, 'pending').items;
  function showDetails(next: ReportTab) {
    setTab(next);
    setReviewed('');
    detailsRef.current?.scrollIntoView({ block: 'start' });
  }
  function showCriteria(next: ScoreFilter) {
    setFilter(next);
    showDetails('criteria');
  }
  return (
    <main className="container pt-8 pb-18">
      <div className="mx-auto w-full max-w-result">
        <BackLink href={backHref}>{backLabel}</BackLink>
        <div className="mt-4 mb-6 flex flex-wrap items-end justify-between gap-4">
          <div className="grid min-w-0 gap-2">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="title-page">{applicant.name}</h1>
              {score.pending ? (
                <Chip tone="warning" icon={IconClock}>
                  판정 보류
                </Chip>
              ) : (
                <Chip tone="done" icon={IconCircleCheck}>
                  채점 완료
                </Chip>
              )}
            </div>
            <MetaLine>
              <span>{assessment.jobRole}</span>
              <span>
                {assessment.title} · v{assessment.version}
              </span>
              {attempt.submittedAt && (
                <span>
                  소요 시간{' '}
                  {formatElapsed(attempt.startedAt, attempt.submittedAt)} /{' '}
                  {assessment.timeLimitMinutes}분
                </span>
              )}
            </MetaLine>
          </div>
          <Button
            disabled={!attempt.traces.length}
            onClick={() => setTrace(attempt.traces[0] ?? null)}
            aria-haspopup="dialog"
          >
            <Icon icon={IconListTree} /> 전체 기록 {attempt.traces.length}건
          </Button>
        </div>
        <ScoreOverview
          score={score}
          focusSkills={assessment.focusSkills}
          filter={tab === 'criteria' ? filter : 'all'}
          onFilter={showCriteria}
        />
        {(score.unmet.length > 0 || pending.length > 0) && (
          <div className="bg-caution-bg text-caution-ink rounded-panel mt-4 flex flex-wrap items-center gap-3 p-4">
            <Icon icon={IconAlertTriangle} />
            {pending.length > 0 && (
              <TextButton onClick={() => showCriteria('pending')}>
                보류 {pending.length}건 검토
              </TextButton>
            )}
            {score.unmet.length > 0 && (
              <TextButton onClick={() => showCriteria('unmet')}>
                필수 조건 미충족 {score.unmet.length}건 확인
              </TextButton>
            )}
          </div>
        )}
        <div className="mt-6 scroll-mt-4" ref={detailsRef}>
          <Tabs<ReportTab>
            label="지원자 리포트"
            options={REPORT_TABS}
            value={tab}
            onChange={(next) => {
              setFilter('all');
              setReviewed('');
              setGuideId(undefined);
              setTab(next);
            }}
          />
          <div className="mt-6">
            {tab === 'overview' && (
              <Profile
                {...context}
                openGuide={(item) => {
                  setGuideId(item.criterion.id);
                  showDetails('guide');
                }}
              />
            )}
            {tab === 'guide' && (
              <InterviewGuide {...context} initialId={guideId} />
            )}
            {tab === 'criteria' && (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="title-section">
                    {criteria.label} · {criteria.items.length}개 항목
                  </h2>
                  {filter !== 'all' && (
                    <TextButton onClick={() => setFilter('all')}>
                      전체 항목 보기
                    </TextButton>
                  )}
                </div>
                <p className="text-caption text-pass-ink mt-2" role="status">
                  {reviewed}
                </p>
                {!criteria.items.length && (
                  <p className="text-cell text-muted py-4">
                    이 조건에 해당하는 항목이 없습니다.
                  </p>
                )}
                <div className="divide-line-row divide-y">
                  {criteria.items.map((item) => (
                    <CriterionReview
                      key={item.criterion.id}
                      item={item}
                      attempt={attempt}
                      onOpen={setTrace}
                      onReview={async (results) => {
                        if (!(await onReview(results))) {
                          setReviewed('');
                          return false;
                        }
                        setReviewed(
                          `‘${item.criterion.name}’ 검토 내용을 반영했습니다.`,
                        );
                        return true;
                      }}
                    />
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
      </div>
      {trace && (
        <TracePanel
          attempt={attempt}
          problems={assessment.problems}
          initial={trace}
          onDismiss={() => setTrace(null)}
        />
      )}
    </main>
  );
}
