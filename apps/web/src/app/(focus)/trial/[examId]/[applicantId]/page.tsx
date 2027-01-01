import type { Metadata } from 'next';
import { AttemptEntry } from '@/components/company/assessment/attempt-entry';

export const metadata: Metadata = {
  title: '팀 모의 응시',
  robots: { index: false },
};

export default async function TrialPage({
  params,
}: PageProps<'/trial/[examId]/[applicantId]'>) {
  return <AttemptEntry mode="trial" {...await params} />;
}
