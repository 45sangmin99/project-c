import {
  modelProposalSchema,
  type Assessment,
  type GeneratedProblem,
} from '@project-c/contracts';
import { z } from 'zod';
import { estimateMinutes } from './plan-validation';
import { replaceProblem, suggestAssessment } from './local-planner';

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

async function generate(
  assessment: Assessment,
  signal: AbortSignal,
  revision?: { problem: GeneratedProblem; request: string },
  guidance?: string,
) {
  const current = revision?.problem;
  signal.throwIfAborted();
  const response = await fetch('/api/company/model', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      mode: 'proposal',
      guidance: guidance?.trim() || undefined,
      jobRole: assessment.jobRole.trim(),
      jobDescription: assessment.jobDescription,
      idealCandidate: assessment.idealCandidate.trim(),
      revision:
        current && revision
          ? {
              request: revision.request.trim(),
              title: current.title,
              scenario: current.scenario,
              instructions: current.instructions,
              estimatedMinutes: current.estimatedMinutes,
              deliverables: current.deliverables,
              resources: current.resources.map(({ name, content }) => ({
                name,
                content,
              })),
              focusSkills: assessment.focusSkills,
            }
          : undefined,
    }),
    signal,
  });
  if (response.status === 403) {
    throw new Error('채용 담당자 계정으로 로그인한 뒤 다시 요청하세요.');
  }
  if (response.status === 429)
    throw new Error('Raon 요청이 많습니다. 잠시 후 다시 시도해 주세요.');
  if (response.status === 503) {
    throw new Error(
      'Raon 모델이 설정되지 않았습니다. 설정 후 다시 시도하세요.',
    );
  }
  if (!response.ok) {
    throw new Error(
      'Raon에서 제안을 받지 못했습니다. 잠시 후 다시 시도하세요.',
    );
  }
  const data: unknown = await response.json().catch(() => null);
  signal.throwIfAborted();
  const result = responseSchema.safeParse(data);
  if (!result.success) {
    throw new Error(
      '생성한 과제의 자료나 채점 기준이 올바르지 않습니다. 다시 요청하세요.',
    );
  }
  return result.data.proposal;
}

// 자동으로 정한 제한 시간만 새 예상 시간에 맞춘다. 담당자가 직접 지정한 값은 보존한다.
function withDuration(previous: Assessment, next: Assessment): Assessment {
  const before = previous.problems.length ? estimateMinutes(previous) : 60;
  return previous.timeLimitMinutes === before
    ? { ...next, timeLimitMinutes: estimateMinutes(next) }
    : next;
}

export async function requestProposal(
  assessment: Assessment,
  signal: AbortSignal,
  guidance?: string,
): Promise<Assessment> {
  return withDuration(
    assessment,
    suggestAssessment(
      assessment,
      await generate(assessment, signal, undefined, guidance),
    ),
  );
}

export async function reviseProposal(
  assessment: Assessment,
  problem: GeneratedProblem,
  request: string,
  signal: AbortSignal,
): Promise<Assessment> {
  if (
    !assessment.problems.some((item) => item.id === problem.id) ||
    !request.trim()
  )
    throw new Error('수정할 문제와 요청 내용을 확인해 주세요.');
  const model = await generate(assessment, signal, { problem, request });
  return withDuration(
    assessment,
    replaceProblem(assessment, problem.id, model),
  );
}
