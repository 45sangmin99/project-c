import {
  assessmentSchema,
  attemptSchema,
  publishedAssessmentSchema,
  type Assessment,
  type Attempt,
  type CriterionResult,
} from '@project-c/contracts';
import { z } from 'zod';
import { createExample, exampleAttempts, localDay } from './examples';
import { scoreAssessment } from './scoring';

const archiveSchema = z.object({
  assessments: z.array(assessmentSchema),
  attempts: z.array(attemptSchema),
  reviews: z.array(
    z.object({
      attemptId: z.string(),
      updatedAt: z.iso.datetime(),
      results: attemptSchema.shape.results,
    }),
  ),
});
export type Workspace = z.infer<typeof archiveSchema>;

export function createWorkspace(now: Date): Workspace {
  const sample = createExample(now);
  return {
    assessments: [sample],
    attempts: exampleAttempts(sample),
    reviews: [],
  };
}

export function readWorkspace(raw: string | null): Workspace {
  if (!raw) {
    return createWorkspace(new Date());
  }
  return archiveSchema.parse(JSON.parse(raw));
}

export function saveAssessment(
  workspace: Workspace,
  input: Assessment,
): Workspace {
  const parsed = (
    input.status === 'draft' ? assessmentSchema : publishedAssessmentSchema
  ).safeParse(input);
  if (!parsed.success) {
    throw new Error('평가 내용과 배점, 초대 명단을 확인해 주세요.');
  }
  const exam = parsed.data;
  const existing = workspace.assessments.find((item) => item.id === exam.id);
  if (existing && existing.status !== 'draft') {
    throw new Error('발행된 평가입니다. 새 버전으로 작성해 주세요.');
  }
  return {
    ...workspace,
    assessments: [
      { ...exam, updatedAt: new Date().toISOString() },
      ...workspace.assessments.filter((item) => item.id !== exam.id),
    ],
  };
}

export function isClosed(
  exam: Assessment,
  today = localDay(new Date()),
): boolean {
  return (
    exam.status === 'closed' ||
    (exam.status === 'open' && exam.deadline < today)
  );
}

export function getAttempts(
  workspace: Workspace,
  exam: Assessment,
  applicantId: string,
): Attempt[] {
  return workspace.attempts
    .filter(
      (attempt) =>
        attempt.assessmentId === exam.id &&
        attempt.assessmentVersion === exam.version &&
        attempt.applicantId === applicantId,
    )
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt));
}

export function saveAttempt(workspace: Workspace, attempt: Attempt): Workspace {
  const exam = workspace.assessments.find(
    (item) => item.id === attempt.assessmentId,
  );
  if (
    !exam ||
    exam.status !== 'open' ||
    exam.version !== attempt.assessmentVersion ||
    !exam.applicants.some((item) => item.id === attempt.applicantId)
  ) {
    throw new Error('평가와 응시자 정보를 다시 확인해 주세요.');
  }
  const latest = getAttempts(workspace, exam, attempt.applicantId)[0];
  if (latest?.id !== attempt.id) {
    if (
      isClosed(exam) ||
      latest?.status === 'in-progress' ||
      workspace.attempts.some((item) => item.id === attempt.id)
    ) {
      throw new Error(
        '응시 상태가 변경되었습니다. 목록에서 다시 확인해 주세요.',
      );
    }
  } else if (
    latest.status !== 'in-progress' ||
    latest.traces.some((row, index) => row.id !== attempt.traces[index]?.id)
  ) {
    throw new Error('다른 화면에서 이미 저장했습니다. 새로고침해 주세요.');
  }
  return {
    ...workspace,
    attempts: [
      attemptSchema.parse(attempt),
      ...workspace.attempts.filter((item) => item.id !== attempt.id),
    ],
  };
}

export function reviewAttempt(
  workspace: Workspace,
  attempt: Attempt,
  results: CriterionResult[],
): Workspace {
  const saved = workspace.attempts.find((item) => item.id === attempt.id);
  const exam = workspace.assessments.find(
    (item) => item.id === attempt.assessmentId,
  );
  if (
    !exam ||
    !saved?.submittedAt ||
    JSON.stringify(saved.results) !== JSON.stringify(attempt.results)
  ) {
    throw new Error('결과가 변경되었습니다. 다시 확인해 주세요.');
  }
  const { pending } = scoreAssessment(exam, results);
  const reviewed = attemptSchema.parse({
    ...saved,
    results,
    status: pending ? 'pending' : 'completed',
  });
  return {
    ...workspace,
    reviews: [
      ...workspace.reviews,
      {
        attemptId: saved.id,
        updatedAt: new Date().toISOString(),
        results: saved.results,
      },
    ],
    attempts: workspace.attempts.map((item) =>
      item.id === saved.id ? reviewed : item,
    ),
  };
}
