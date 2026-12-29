import type { Metadata } from 'next';
import { hiringDataSchema } from '@project-c/contracts';
import { notFound, redirect } from 'next/navigation';
import { BuilderEntry } from '@/components/company/assessment/builder-entry';
import { isProctoringEnabled } from '@/lib/proctoring-enabled';
import { fetchApi } from '@/lib/server/api';
import { findAssessments, findCompany } from '@/lib/server/exams';
import { z } from 'zod';
import { requireLogin } from '@/lib/server/require-login';

export const metadata: Metadata = { title: '기업 시험 만들기' };

export default async function EditExamPage({
  params,
}: PageProps<'/company/exams/[examId]/edit'>) {
  const { examId } = await params;
  await requireLogin(`/company/exams/${examId}/edit`);
  if (examId.startsWith('local-')) {
    return <BuilderEntry draftId={examId} />;
  }
  if (z.uuid().safeParse(examId).success) {
    const [data, company] = await Promise.all([
      findAssessments(examId),
      findCompany(),
    ]);
    const organizationId = data.owners[examId];
    const openingId = await findOpeningId(organizationId, examId);
    if (openingId) {
      // 공고의 평가는 지원자 없이 발행하고 공고에서 초대한다. 공고를 아는 화면에서 이어서 쓴다.
      redirect(
        '/company/hiring?' +
          new URLSearchParams({
            org: organizationId,
            job: openingId,
            view: 'assessment',
          }),
      );
    }
    return (
      <BuilderEntry
        draftId={examId}
        data={data}
        canProctor={isProctoringEnabled()}
        organizations={company.organizations}
      />
    );
  }
  notFound();
}

/** 아직 발행하지 않은 이 초안을 쓰는, 마감하지 않은 공고 */
async function findOpeningId(
  organizationId: string,
  planId: string,
): Promise<string | undefined> {
  const response = await fetchApi('/company/recruiting/' + organizationId);
  if (!response.ok) {
    throw new Error('채용 정보를 불러오지 못했습니다.');
  }
  return hiringDataSchema
    .parse(await response.json())
    .jobs.find((job) => job.planId === planId && !job.examId && !job.closed)
    ?.id;
}
