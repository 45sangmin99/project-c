import type { Metadata } from 'next';
import { BuilderEntry } from '@/components/company/assessment/builder-entry';

export const metadata: Metadata = { title: '기업 시험 만들기' };

export default async function NewExamPage({
  searchParams,
}: PageProps<'/company/exams/new'>) {
  const { source } = await searchParams;
  return (
    <BuilderEntry sourceId={typeof source === 'string' ? source : undefined} />
  );
}
