import { z } from 'zod';
import type { HiringData } from '@project-c/contracts';
import { jobStep } from '../hiring-plan';
import {
  runQuery,
  type Context,
  type Finding,
} from '../../app/(company)/company/hiring/agent-tools';
import { reviewEvidence } from '../../app/(company)/company/hiring/agent-screening';

export const splitSchema = z.strictObject({
  interviewThrough: z
    .int()
    .min(1)
    .max(4999)
    .describe('서류 1등부터 바로 면접으로 갈 마지막 순위'),
  assessmentThrough: z
    .int()
    .min(2)
    .max(5000)
    .describe('면접 직행자 다음부터 AI 평가를 받을 마지막 누적 순위'),
  reviewCount: z
    .int()
    .min(0)
    .max(5)
    .describe('남은 사람 중 근거와 함께 추천할 인원. 없으면 0'),
  interviewMail: z.boolean().describe('면접 직행자에게 안내 메일 요청'),
  rejectionMail: z
    .boolean()
    .describe('추가 검토자를 제외한 나머지에게 탈락 메일 요청'),
});

export async function planScreeningSplit(
  args: z.infer<typeof splitSchema>,
  ctx: Context,
  job: HiringData['jobs'][number],
  url: string,
  signal: AbortSignal,
): Promise<(Finding & { split: NonNullable<Finding['split']> }) | string> {
  const {
    interviewThrough,
    assessmentThrough,
    reviewCount,
    interviewMail,
    rejectionMail,
  } = args;
  if (
    job.closed ||
    job.stages[0] !== '서류' ||
    job.stages[1] !== 'AI 평가' ||
    job.stages.indexOf('면접') < 2
  )
    return '현재 공고의 전형 순서로는 면접과 AI 평가를 함께 진행할 수 없어요.';
  if (interviewThrough >= assessmentThrough)
    return 'AI 평가 마지막 순위는 면접 직행 마지막 순위보다 커야 해요.';
  const screening = ctx.people.filter(
    (p) => p.jobId === job.id && p.stage === '서류',
  );
  if (screening.some((p) => p.screeningScore == null))
    return '서류 점수가 없는 지원자가 있어요. 명단을 확인해 주세요.';
  if (
    screening.length < assessmentThrough + reviewCount ||
    screening.length > 5000
  )
    return (
      '현재 서류 지원자 ' +
      screening.length +
      '명으로는 요청한 순위와 추가 검토 인원을 나눌 수 없어요.'
    );
  // 한 번 정한 동점 순서를 유지한다. 순위를 다시 계산하면 경계의 지원자가 바뀔 수 있다.
  const ranked = runQuery(
    jobStep.parse({
      stage: '서류',
      metric: '서류',
      order: 'high',
      take: assessmentThrough,
    }),
    { ...ctx, people: screening },
    undefined,
    undefined,
    new Map(),
  );
  const ids = ranked.ids;
  if (ids.length !== assessmentThrough)
    return '서류 순위를 확정하지 못해 작업을 중단했어요.';
  const direct = new Set(ids.slice(0, interviewThrough));
  if (
    screening.some(
      (p) => direct.has(p.id) && (p.inviteId || ctx.entries.has(p.id)),
    )
  )
    return '면접 직행 대상에 이미 평가에 연결된 지원자가 있어요. 명단을 확인해 주세요.';
  const moved = new Set(ids);
  const rest = screening.filter((p) => !moved.has(p.id));
  let details: Finding['details'] = [];
  if (reviewCount) {
    try {
      const review = await reviewEvidence(
        ctx,
        url,
        signal,
        rest,
        '남은 서류 지원자',
        undefined,
        undefined,
        true,
        reviewCount,
      );
      if (review.details.length !== reviewCount)
        return (
          '지원서 원문에서 추가 검토할 ' +
          reviewCount +
          '명의 근거를 모두 확인하지 못해 이동과 메일을 보류했어요.'
        );
      details = review.details;
    } catch (error) {
      if (signal.aborted) throw error;
      return '지원서 원문을 불러오지 못해 전형 이동과 메일을 보류했어요.';
    }
  }
  const reviewIds = details.map((d) => d.id);
  const held = new Set(reviewIds);
  const rejectionIds = rest.map((p) => p.id).filter((id) => !held.has(id));
  if (rejectionMail && !rejectionIds.length)
    return '추가 검토 대상 외에 탈락 메일을 받을 지원자가 없어요.';
  const interviewIds = ids.slice(0, interviewThrough),
    assessmentIds = ids.slice(interviewThrough);
  const summary = [
    '면접 ' +
      interviewIds.length +
      '명' +
      (interviewMail ? ' 및 안내 메일' : ''),
    'AI 평가 ' + assessmentIds.length + '명',
    reviewCount ? '추가 검토 ' + reviewCount + '명' : '',
    rejectionMail
      ? '탈락 메일 ' + rejectionIds.length.toLocaleString('ko-KR') + '명'
      : '',
  ]
    .filter(Boolean)
    .join(' · ');
  return {
    step: jobStep.parse({ stage: '서류', show: 'summary', action: 'move' }),
    ids,
    details,
    summary,
    previewAction: true,
    split: {
      interviewIds,
      assessmentIds,
      reviewIds,
      rejectionIds,
      interviewMail,
      rejectionMail,
    },
  };
}
