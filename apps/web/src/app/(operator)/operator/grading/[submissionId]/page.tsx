import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { sampleGraderAccount } from '@/app/sample-account';
import { sampleGradings } from '@/app/sample-gradings';
import { BlindGrading } from '@/components/operator/blind-grading';
import { requireAdmin } from '@/lib/server/require-admin';

type GradingPageProps = PageProps<'/operator/grading/[submissionId]'>;

function hasSubmission(submissionId: string): boolean {
  return sampleGradings.some(
    ({ submission }) => submission.id === submissionId,
  );
}

export async function generateMetadata({
  params,
}: GradingPageProps): Promise<Metadata> {
  const { submissionId } = await params;
  return hasSubmission(submissionId)
    ? { title: `제출물 ${submissionId} 채점` }
    : {};
}

export default async function GradingPage({ params }: GradingPageProps) {
  const { submissionId } = await params;
  await requireAdmin(`/operator/grading/${submissionId}`);
  if (!hasSubmission(submissionId)) {
    notFound();
  }
  return (
    <BlindGrading
      key={submissionId}
      submissionId={submissionId}
      graderLabel={sampleGraderAccount.note}
    />
  );
}
