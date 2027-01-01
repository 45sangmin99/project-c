import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { findChecks } from '@/components/author/content-checks';
import { VerifyChecks } from '@/components/author/verify-checks';
import { ProblemReview } from '@/components/operator/problem-review';
import { BackLink } from '@/components/ui/layout';
import { formatKoreanTime } from '@/lib/korean-time';
import { findProblemToReview } from '@/lib/server/admin';
import { requireAdmin } from '@/lib/server/require-admin';

export const metadata: Metadata = { title: '문제 승인' };

export default async function ReviewPage({
  params,
}: PageProps<'/operator/reviews/[problemId]'>) {
  const { problemId } = await params;
  const { isTest } = await requireAdmin(`/operator/reviews/${problemId}`);
  const problem = await findProblemToReview(problemId);
  if (!problem) {
    notFound();
  }
  const { title, authorName, requestedAt, content } = problem;
  return (
    <main className="container pt-9 pb-18">
      <BackLink href="/operator/reviews">문제 승인</BackLink>
      <h1 className="title-page mt-4">{title}</h1>
      <p className="text-cell mt-2">
        {authorName}, {formatKoreanTime(requestedAt)} 신청
      </p>
      <div className="mt-8">
        <VerifyChecks checks={findChecks(content)} isReadOnly />
      </div>
      <ProblemReview
        key={requestedAt}
        problem={problem}
        catalog={!isTest && process.env.PROBLEM_CATALOG_ENABLED === 'true'}
      />
    </main>
  );
}
