import type { AdminProblemSummary } from '@project-c/contracts';
import { IconCircleCheck, IconRotate } from '@tabler/icons-react';
import type { Metadata } from 'next';
import { ButtonLink } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import { EmptyState } from '@/components/ui/layout';
import { ListRow } from '@/components/ui/list-row';
import { formatKoreanTime } from '@/lib/korean-time';
import { findProblemsToReview } from '@/lib/server/admin';
import { requireAdmin } from '@/lib/server/require-admin';

export const metadata: Metadata = { title: '문제 승인' };

export default async function ReviewsPage() {
  await requireAdmin('/operator/reviews');
  const { waiting, decided } = await findProblemsToReview();
  return (
    <main className="container pt-11 pb-18">
      <h1 className="title-page">문제 승인</h1>
      <p className="text-reading mt-2">
        승인해도 문제 목록에는 아직 나오지 않습니다.
      </p>
      <section className="mt-7">
        <h2 className="title-section mb-2">기다리는 문제 {waiting.length}개</h2>
        {waiting.length > 0 ? (
          waiting.map((problem) => (
            <ListRow
              key={problem.id}
              title={problem.title}
              details={[
                problem.authorName,
                `${formatKoreanTime(problem.requestedAt)} 신청`,
              ]}
            >
              <ButtonLink
                size="small"
                variant="primary"
                href={`/operator/reviews/${problem.id}`}
                aria-label={`${problem.title} 검토하기`}
              >
                검토하기
              </ButtonLink>
            </ListRow>
          ))
        ) : (
          <EmptyState
            title="기다리는 문제가 없어요"
            description="회원이 공개를 신청하면 여기에 나옵니다."
          />
        )}
      </section>
      {decided.length > 0 && (
        <section className="mt-10">
          <h2 className="title-section mb-2">최근에 처리한 문제</h2>
          {decided.map((problem) => (
            <DecidedRow key={problem.id} problem={problem} />
          ))}
        </section>
      )}
    </main>
  );
}

interface DecidedRowProps {
  readonly problem: AdminProblemSummary;
}

function DecidedRow({ problem }: DecidedRowProps) {
  const { id, title, authorName, state, requestedAt, decidedAt } = problem;
  return (
    <ListRow
      title={title}
      details={[
        authorName,
        `${formatKoreanTime(decidedAt ?? requestedAt)} 처리`,
      ]}
    >
      {state === 'approved' ? (
        <Chip icon={IconCircleCheck} tone="done">
          승인함
        </Chip>
      ) : (
        <Chip icon={IconRotate} tone="warning">
          돌려보냄
        </Chip>
      )}
      <ButtonLink
        size="small"
        href={`/operator/reviews/${id}`}
        aria-label={`${title} 내용 보기`}
      >
        내용 보기
      </ButtonLink>
    </ListRow>
  );
}
