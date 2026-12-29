import { modelProposalSchema, type Assessment } from '@project-c/contracts';
import { z } from 'zod';
import { suggestAssessment } from './local-planner';

// 응시 채팅이 공개 자료와 지문 전체를 전달할 수 있는 크기의 제안만 받는다.
const responseSchema = z.object({
  proposal: modelProposalSchema.refine((proposal) => {
    const names = proposal.resources.map((item) => item.name.trim());
    return (
      proposal.title.length <= 200 &&
      proposal.scenario.length <= 1000 &&
      proposal.instructions.length <= 2000 &&
      proposal.resources.every(
        (item) =>
          item.name.trim().length > 0 &&
          item.name.length <= 200 &&
          item.content.trim().length > 0 &&
          item.content.length <= 8000,
      ) &&
      new Set(names).size === names.length &&
      [proposal.requirement, ...proposal.deliverables].join('\n').length <= 1000
    );
  }),
});

export async function requestProposal(
  assessment: Assessment,
  signal: AbortSignal,
): Promise<Assessment> {
  signal.throwIfAborted();
  const response = await fetch('/api/company/model', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      mode: 'proposal',
      jobRole: assessment.jobRole.trim(),
      idealCandidate: assessment.idealCandidate.trim(),
    }),
    signal,
  });
  if (response.status === 403) {
    throw new Error('채용 담당자 계정으로 로그인한 뒤 다시 요청하세요.');
  }
  if (response.status === 503) {
    throw new Error(
      'Raon 모델이 설정되지 않았습니다. 설정 후 다시 시도하거나 AI 요청을 해제해 예시 모드를 선택하세요.',
    );
  }
  if (!response.ok) {
    throw new Error(
      'Raon에서 제안을 받지 못했습니다. 다시 시도하거나 AI 요청을 해제해 예시 모드를 선택하세요.',
    );
  }
  const data: unknown = await response.json().catch(() => null);
  signal.throwIfAborted();
  const result = responseSchema.safeParse(data);
  if (!result.success) {
    throw new Error(
      '생성한 과제의 자료나 채점 기준이 올바르지 않습니다. 다시 요청하거나 예시 모드를 선택하세요.',
    );
  }
  return suggestAssessment(assessment, result.data.proposal);
}
