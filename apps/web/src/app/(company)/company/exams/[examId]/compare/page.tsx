import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import {
  findSamplePairSummary,
  getSampleResults,
} from '@/app/sample-applicant-results';
import { findSampleProblem } from '@/app/sample-problems';
import { CandidateComparison } from '@/components/company/assessment/candidate-comparison';
import { ApplicantPicker } from '@/components/company/applicant-picker';
import {
  createApplicantHref,
  type ApplicantPair,
  type ApplicantResult,
} from '@/components/company/applicant-result';
import { ComparisonSummary } from '@/components/company/comparison-summary';
import type { CompanyExam } from '@/components/company/exam';
import { SkillDifferences } from '@/components/company/skill-differences';
import { UnscoredRecords } from '@/components/company/unscored-records';
import { WeightedTotals } from '@/components/company/weighted-totals';
import { ButtonLink } from '@/components/ui/button';
import { BackLink, EmptyState, MetaLine } from '@/components/ui/layout';
import { findCompanyExam } from '@/lib/server/exams';
import { requireLogin } from '@/lib/server/require-login';

export const metadata: Metadata = { title: '지원자 역량 비교' };

export default async function ComparePage({
  params,
  searchParams,
}: PageProps<'/company/exams/[examId]/compare'>) {
  const { examId } = await params;
  await requireLogin(`/company/exams/${examId}/compare`);
  if (examId.startsWith('local-') || examId.startsWith('sample-')) {
    return <CandidateComparison examId={examId} />;
  }
  const exam = await findCompanyExam(examId);
  if (!exam) {
    notFound();
  }
  const results = getSampleResults(exam);
  const pair = findPair(results, (await searchParams).applicants);
  const difficulty = findSampleProblem(exam.problemId)?.difficulty;
  return (
    <main className="container pt-[30px] pb-18">
      <BackLink href="/company/exams">시험 목록</BackLink>
      <div className="mt-2.5 flex flex-wrap items-end justify-between gap-x-6 gap-y-3.5 border-b border-line pb-5">
        <div>
          <h1 className="title-studio mb-[5px]">지원자 비교</h1>
          <MetaLine>
            <span>{exam.name}</span>
            <span>{exam.problemTitle}</span>
            {difficulty && <span>{difficulty}</span>}
            <span>{exam.timeLimitMinutes}분</span>
            {pair && <span>채점 기준 버전 {pair[0].rubricVersion}</span>}
          </MetaLine>
        </div>
        {pair && (
          <ApplicantPicker
            applicants={exam.applicants}
            comparableIds={results.map(({ id }) => id)}
            selectedIds={pair.map(({ id }) => id)}
          />
        )}
      </div>
      {pair ? (
        <Comparison key={pair[0].id + pair[1].id} exam={exam} pair={pair} />
      ) : (
        <NotComparable exam={exam} results={results} />
      )}
    </main>
  );
}

/** 주소에 담긴 두 사람을 찾는다. 없거나 틀리면 목록의 앞 두 사람을 고른다. */
function findPair(
  results: readonly ApplicantResult[],
  query: string | string[] | undefined,
): ApplicantPair | null {
  const ids = typeof query === 'string' ? query.split(',') : [];
  const selected = results.filter(({ id }) => ids.includes(id));
  const [first, second] = selected.length === 2 ? selected : results;
  return first && second ? [first, second] : null;
}

interface ComparisonProps {
  readonly exam: CompanyExam;
  readonly pair: ApplicantPair;
}

function Comparison({ exam, pair }: ComparisonProps) {
  return (
    <>
      <ComparisonSummary
        examId={exam.id}
        pair={pair}
        summary={findSamplePairSummary(
          exam.id,
          pair.map(({ id }) => id),
        )}
      />
      <SkillDifferences examId={exam.id} pair={pair} />
      <UnscoredRecords
        examId={exam.id}
        timeLimitMinutes={exam.timeLimitMinutes}
        pair={pair}
      />
      <WeightedTotals applicants={pair} initialWeights={exam.weights} />
    </>
  );
}

interface NotComparableProps {
  readonly exam: CompanyExam;
  readonly results: readonly ApplicantResult[];
}

function NotComparable({ exam, results }: NotComparableProps) {
  const listLink: ReactNode = (
    <ButtonLink href="/company/exams">시험 목록 보기</ButtonLink>
  );
  if (exam.state === 'draft') {
    return (
      <EmptyState
        title="아직 시작하지 않은 시험이에요"
        description="지원자를 초대하고 두 명이 시험을 마치면 여기에서 비교할 수 있습니다."
        action={listLink}
      />
    );
  }
  const [onlyResult] = results;
  const progress = `지원자 ${exam.applicants.length}명 가운데 ${results.length}명이 시험을 마쳤습니다.`;
  const outlook =
    exam.state === 'closed'
      ? '응시 기간이 끝나 비교할 사람이 더 늘지 않습니다.'
      : '두 명이 마치면 비교할 수 있습니다.';
  return (
    <EmptyState
      title={
        onlyResult
          ? '비교할 지원자가 한 명뿐이에요'
          : '시험을 마친 지원자가 없어요'
      }
      description={`${progress} ${outlook}`}
      action={
        onlyResult ? (
          <ButtonLink href={createApplicantHref(exam.id, onlyResult.id)}>
            {onlyResult.name}의 결과 보기
          </ButtonLink>
        ) : (
          listLink
        )
      }
    />
  );
}
