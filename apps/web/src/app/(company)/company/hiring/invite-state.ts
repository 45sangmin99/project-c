import { listInvitableStages } from '@project-c/contracts';
import type { ExamApplicant } from '@/components/company/exam';

export const INVITE_STATES = [
  '응시 전',
  '응시 중',
  '응시 완료',
  '동의 철회',
] as const;
export type InviteState = (typeof INVITE_STATES)[number];

type Applicant = Pick<ExamApplicant, 'state' | 'hasWithdrawn'>;

export function getInviteState({
  state,
  hasWithdrawn,
}: Applicant): InviteState {
  if (hasWithdrawn) {
    return '동의 철회';
  }
  if (state === 'not-started') {
    return '응시 전';
  }
  return state === 'completed' ? '응시 완료' : '응시 중';
}

interface Candidate {
  readonly stage: string;
  readonly inviteId: string | null;
}

/** 응시 링크를 새로 만들 수 있는 지원자인지. API도 같은 조건으로 거절한다. */
export function canInvite(
  { stage, inviteId }: Candidate,
  stages: readonly string[],
): boolean {
  return inviteId === null && listInvitableStages(stages).includes(stage);
}
