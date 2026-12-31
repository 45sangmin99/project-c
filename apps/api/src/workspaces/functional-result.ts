import { z } from 'zod';
import type { WorkspaceAnalysis } from '@project-c/contracts';
import { fail, type Attempt } from './workspace-policy.js';

const receipt = z.object({
  protocol: z.literal('functional-v1'),
  attemptId: z.string().min(1),
  submissionId: z.string().min(1),
  problemId: z.literal('musinsa'),
  status: z.enum(['COMPLETE', 'PARTIAL', 'REVIEW']),
  reason: z.string().max(80).optional(),
  base: z
    .object({
      points: z.int().min(0).max(100).nullable(),
      observed: z.int().min(0).max(100),
      total: z.literal(100),
    })
    .optional(),
});

function publicReason(reason?: string) {
  switch (reason) {
    case 'NO_RUNNABLE_FILES':
      return 'no-files';
    case 'JVM_REQUIRED':
    case 'NODE_REQUIRED':
    case 'EXTERNAL_DB_REQUIRED':
      return 'runtime';
    case 'UNSUPPORTED_LAYOUT':
      return 'layout';
    default:
      return 'unverified';
  }
}

/** 실행 검사의 배점만 반환한다. 상세 로그와 숨은 테스트, 권한 정보는 내보내지 않는다. */
export function functionalResult(
  raw: unknown,
  attempt: Pick<Attempt, 'id' | 'submissionId' | 'problemId'>,
): WorkspaceAnalysis {
  const parsed = receipt.safeParse(raw);
  if (
    !parsed.success ||
    parsed.data.attemptId !== attempt.id ||
    parsed.data.submissionId !== attempt.submissionId ||
    parsed.data.problemId !== attempt.problemId
  ) {
    return fail(
      'INTEGRITY',
      '제출본과 기능 채점 기록을 확인할 수 없어요.',
      503,
    );
  }
  const { status, base, reason } = parsed.data;
  if (status === 'REVIEW') {
    if (base && (base.points !== null || base.observed !== 0)) {
      return fail('INTEGRITY', '실행 검토 기록을 확인할 수 없어요.', 503);
    }
    return { state: 'review', reason: publicReason(reason) };
  }
  if (
    !base ||
    base.points === null ||
    base.observed < 1 ||
    base.points > base.observed ||
    (base.observed === 100) !== (status === 'COMPLETE')
  ) {
    return fail('INTEGRITY', '기능 채점 범위를 확인할 수 없어요.', 503);
  }
  return {
    state: 'functional',
    points: base.points,
    observed: base.observed,
    total: base.total,
  };
}
