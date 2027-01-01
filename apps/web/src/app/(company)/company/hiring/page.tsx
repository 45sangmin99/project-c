import { hiringDataSchema } from '@project-c/contracts';
import { fetchApi } from '@/lib/server/api';
import { BuilderEntry } from '@/components/company/assessment/builder-entry';
import { isProctoringEnabled } from '@/lib/proctoring-enabled';
import { notFound } from 'next/navigation';
import { findCompany, findAssessments } from '@/lib/server/exams';
import { requireLogin } from '@/lib/server/require-login';
import { EmptyState } from '@/components/ui/layout';
import { Hiring } from './hiring';

export const metadata = { title: '채용 관리' };
export default async function HiringPage({
  searchParams,
}: PageProps<'/company/hiring'>) {
  const user = await requireLogin('/company/hiring');
  const { organizations, exams } = user
    ? await findCompany()
    : { organizations: [], exams: [] };
  const { org, job, view } = await searchParams;
  const selected = organizations.find((o) => o.id === org) ?? organizations[0];
  if (!selected)
    return (
      <main className="container py-12">
        <EmptyState
          title="기업 담당자 계정이 필요합니다"
          description="소속 기업이 등록된 계정으로 로그인해 주세요."
        />
      </main>
    );
  const response = await fetchApi('/company/recruiting/' + selected.id);
  if (!response.ok) throw new Error('채용 정보를 불러오지 못했습니다.');
  const data = hiringDataSchema.parse(await response.json());
  if (view === 'assessment') {
    const opening = data.jobs.find((j) => j.id === job);
    if (
      !opening ||
      opening.closed ||
      opening.examId ||
      !opening.stages.includes('AI 평가')
    )
      notFound();
    const draftId = opening.planId ?? undefined;
    const back = '/company/hiring?org=' + selected.id + '&job=' + opening.id;
    return (
      <BuilderEntry
        key={opening.id}
        opening={{
          id: opening.id,
          title: opening.title,
          description: opening.description,
          idealCandidate: opening.idealCandidate,
          back,
        }}
        organizations={[selected]}
        draftId={draftId}
        data={draftId ? await findAssessments(draftId) : undefined}
        canProctor={isProctoringEnabled()}
      />
    );
  }
  const examIds = new Set(data.jobs.map(({ examId }) => examId));
  return (
    <Hiring
      key={selected.id + ':' + (job ?? '')}
      userId={user?.id}
      linkedExams={exams.filter(({ id }) => examIds.has(id))}
      canProctor={isProctoringEnabled()}
      org={selected.id}
      organizations={organizations}
      data={
        process.env.NODE_ENV === 'development' &&
        selected.id === '00000000-0000-4000-8000-000000001000'
          ? (await import('./preview-scores')).previewScores(data)
          : data
      }
    />
  );
}
