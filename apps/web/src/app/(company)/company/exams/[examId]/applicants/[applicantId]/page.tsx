import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { useId, type ReactNode } from 'react';
import { findSampleResult } from '@/app/sample-applicant-results';
import { AttemptStatus } from '@/components/attempt/attempt-status';
import type { ApplicantResult } from '@/components/company/applicant-result';
import { AttemptEntry } from '@/components/company/assessment/attempt-entry';
import { CriterionEvidenceTabs } from '@/components/company/criterion-evidence-tabs';
import type { CompanyExam, ExamApplicant } from '@/components/company/exam';
import {
  EXAMS_LABEL,
  findReturn,
  toSearchParams,
} from '@/components/company/return-path';
import { formatMonthDay } from '@/components/company/exam-dates';
import {
  Mismatches,
  MismatchNote,
} from '@/components/company/unscored-records';
import { DeskReview } from '@/components/proctoring/desk/desk-review';
import { IdentityReview } from '@/components/proctoring/identity/identity-review';
import { RECORDING_ANCHOR } from '@/components/proctoring/recording-anchor';
import { RecordingReview } from '@/components/proctoring/recording-review';
import { ReviewerGate } from '@/components/proctoring/reviewer/reviewer-gate';
import { ConditionList } from '@/components/report/condition-list';
import { EvidenceTimeline } from '@/components/report/evidence-timeline';
import { CandidateDetails } from '@/components/company/assessment/candidate-comparison';
import {
  skillProfile,
  standardCandidates,
} from '@/components/company/assessment/candidates';
import { calculateTotal } from '@/components/report/skills';
import { ButtonLink } from '@/components/ui/button';
import { BackLink, EmptyState, MetaLine } from '@/components/ui/layout';
import { isProctoringEnabled } from '@/lib/proctoring-enabled';
import { isGeneratedExam } from '@project-c/contracts';
import { findCompanyExam, findAssessments } from '@/lib/server/exams';
import { requireLogin } from '@/lib/server/require-login';

const WITHDRAWN =
  '지원자가 동의를 철회해 응시 기록과 영상을 지웠습니다. 다시 볼 수 없습니다.';

type ApplicantPageProps =
  PageProps<'/company/exams/[examId]/applicants/[applicantId]'>;

interface ExamEntry {
  readonly exam: CompanyExam;
  readonly applicant: ExamApplicant;
}

async function findEntry(
  params: ApplicantPageProps['params'],
): Promise<ExamEntry | null> {
  const { examId, applicantId } = await params;
  await requireLogin(`/company/exams/${examId}/applicants/${applicantId}`);
  if (examId.startsWith('local-') || examId.startsWith('sample-')) {
    return null;
  }
  const exam = await findCompanyExam(examId);
  const applicant = exam?.applicants.find(({ id }) => id === applicantId);
  return exam && applicant ? { exam, applicant } : null;
}

export async function generateMetadata({
  params,
}: ApplicantPageProps): Promise<Metadata> {
  const entry = await findEntry(params);
  return entry ? { title: `${entry.applicant.name} 결과` } : {};
}

export default async function ApplicantPage({
  params,
  searchParams,
}: ApplicantPageProps) {
  const ids = await params;
  const entry = await findEntry(params);
  if (ids.examId.startsWith('local-') || ids.examId.startsWith('sample-')) {
    return <AttemptEntry mode="report" {...ids} />;
  }
  if (!entry) {
    notFound();
  }
  const { exam, applicant } = entry;
  const { inviteToken } = applicant;
  const records =
    !applicant.hasWithdrawn &&
    exam.isProctored &&
    inviteToken !== null &&
    isProctoringEnabled() ? (
      <ReviewerGate>
        <p className="mt-13 rounded-control bg-soft px-5 py-4 leading-[1.7] text-ink">
          아래의 자동 확인은 지원자의 기기에서 한 것이고 자주 틀립니다. 사진과
          영상을 직접 보고 판단해 주세요.
        </p>
        <ResultSection title="본인 확인" aside="점수에 넣지 않습니다">
          <IdentityReview inviteToken={inviteToken} />
        </ResultSection>
        <ResultSection title="책상과 배치" aside="점수에 넣지 않습니다">
          <DeskReview inviteToken={inviteToken} />
        </ResultSection>
        <ResultSection
          id={RECORDING_ANCHOR}
          title="감독 기록 확인"
          aside="점수에 넣지 않습니다"
        >
          <RecordingReview inviteToken={inviteToken} />
        </ResultSection>
      </ReviewerGate>
    ) : null;
  if (isGeneratedExam(exam.problemId)) {
    return (
      <>
        {applicant.hasWithdrawn && (
          <p className="container mt-8 text-caution-ink">{WITHDRAWN}</p>
        )}
        <AttemptEntry
          mode="report"
          {...ids}
          opening={exam.opening}
          server={await findAssessments(exam.id, applicant.id)}
        />
        {records && (
          <div className="container pb-18">
            <div className="mx-auto max-w-result">{records}</div>
          </div>
        )}
      </>
    );
  }
  const result = applicant.hasWithdrawn
    ? undefined
    : findSampleResult(exam, applicant);
  const search = toSearchParams(await searchParams);
  const back = findReturn(search, exam.id, exam.opening);
  return (
    <main className="container pt-8 pb-18">
      <div className="mx-auto max-w-result">
        <BackLink href={back.href}>{back.label}</BackLink>
        <h1 className="mt-4 mb-2 title-page">{applicant.name}</h1>
        <MetaLine>
          <span>{exam.name}</span>
          <span>{exam.problemTitle}</span>
          {result ? (
            <span>채점 기준 버전 {result.rubricVersion}</span>
          ) : (
            <span>
              {applicant.hasWithdrawn ? (
                '동의 철회'
              ) : (
                <AttemptStatus state={applicant.state} />
              )}
            </span>
          )}
        </MetaLine>
        {result ? (
          <Result exam={exam} result={result} />
        ) : (
          <div className="mt-8 border-t border-line">
            <EmptyState
              title={
                applicant.hasWithdrawn
                  ? '볼 수 있는 결과가 없습니다'
                  : '아직 볼 수 있는 결과가 없어요'
              }
              description={describeMissingResult(exam, applicant)}
              action={
                <ButtonLink href="/company/exams">{EXAMS_LABEL}</ButtonLink>
              }
            />
          </div>
        )}
        {records}
      </div>
    </main>
  );
}

function describeMissingResult(
  exam: CompanyExam,
  applicant: ExamApplicant,
): string {
  if (applicant.hasWithdrawn) {
    return WITHDRAWN;
  }
  if (applicant.state !== 'not-started') {
    return '시험을 마치고 채점이 끝나면 역량별 점수와 근거를 볼 수 있습니다.';
  }
  if (exam.state === 'closed') {
    return '시험을 시작하지 않은 채로 응시 기간이 끝났습니다.';
  }
  return exam.endsOn
    ? `아직 시험을 시작하지 않았습니다. ${formatMonthDay(exam.endsOn)}까지 시작할 수 있습니다.`
    : '아직 시험을 시작하지 않았습니다.';
}

interface ResultProps {
  readonly exam: CompanyExam;
  readonly result: ApplicantResult;
}

/** 기업이 보는 결과. 개인 연습의 조언과 다음 문제 추천은 넣지 않는다. */
function Result({ exam, result }: ResultProps) {
  const { scores, conditions, criteria, records } = result;
  const foundCount = conditions.filter(
    ({ result: found }) => found !== 'missed',
  ).length;
  const summary = standardCandidates(exam, [result]).find(
    (row) => row.person.id === result.id,
  )?.score;
  return (
    <>
      <section className="mt-6 rounded-panel border border-line">
        <div className="flex items-center justify-between p-4">
          <h2 className="title-section">평가 요약</h2>
          <span className="title-section">
            총점 {calculateTotal(scores, exam.weights)} / 100
          </span>
        </div>
        {summary && (
          <CandidateDetails
            name={result.name}
            score={summary}
            profile={skillProfile(summary)}
          />
        )}
      </section>
      <dl className="text-cell mt-4 divide-y divide-line-row border-y border-line">
        <Fact name="도구와 모델">{result.tool}</Fact>
        <Fact name="응시">
          {formatMonthDay(result.finishedOn)} · {result.usedMinutes}분 사용
        </Fact>
        <Fact name="기록 불일치">
          <Mismatches applicant={result} baseHref="" />
        </Fact>
      </dl>
      <ResultSection
        title="채점 근거"
        aside="역량마다 세부 항목 점수를 더합니다"
      >
        <CriterionEvidenceTabs scores={scores} criteria={criteria} />
      </ResultSection>
      <ResultSection
        title="고객의 숨은 조건"
        aside={`${conditions.length}개 중 ${foundCount}개를 알아냈습니다`}
      >
        <ConditionList conditions={conditions} />
      </ResultSection>
      <ResultSection
        title="행동 기록"
        aside="시험을 시작한 때부터 잰 시간입니다"
      >
        <EvidenceTimeline records={records} />
      </ResultSection>
      <div className="mt-9">
        <MismatchNote />
      </div>
    </>
  );
}

interface FactProps {
  readonly name: string;
  readonly children: ReactNode;
}

function Fact({ name, children }: FactProps) {
  return (
    <div className="grid grid-cols-[var(--space-96)_minmax(0,1fr)] gap-3 py-3 leading-[1.6]">
      <dt className="label-field text-ink">{name}</dt>
      <dd>{children}</dd>
    </div>
  );
}

interface SectionHeadingProps {
  readonly id: string;
  readonly title: string;
  readonly aside: string;
}

function SectionHeading({ id, title, aside }: SectionHeadingProps) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-4.5 gap-y-1">
      <h2 id={id} className="title-dialog">
        {title}
      </h2>
      <p className="text-caption text-muted">{aside}</p>
    </div>
  );
}

interface ResultSectionProps {
  /** 다른 화면에서 이 칸으로 바로 올 때 쓰는 이름 */
  readonly id?: string;
  readonly title: string;
  readonly aside: string;
  readonly children: ReactNode;
}

function ResultSection({ id, title, aside, children }: ResultSectionProps) {
  const titleId = useId();
  return (
    <section
      id={id}
      aria-labelledby={titleId}
      className="mt-13 border-t border-line pt-9"
    >
      <SectionHeading id={titleId} title={title} aside={aside} />
      <div className="mt-3.5">{children}</div>
    </section>
  );
}
