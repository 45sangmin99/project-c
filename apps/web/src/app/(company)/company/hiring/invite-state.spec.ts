import { expect, test } from 'vitest';
import { canInvite, getInviteState } from './invite-state';

test('동의를 철회한 지원자는 응시를 마쳤어도 철회로 보여 준다', () => {
  expect(getInviteState({ state: 'not-started' })).toBe('응시 전');
  expect(getInviteState({ state: 'in-progress' })).toBe('응시 중');
  expect(getInviteState({ state: 'completed' })).toBe('응시 완료');
  expect(getInviteState({ state: 'completed', hasWithdrawn: true })).toBe(
    '동의 철회',
  );
});

test('초대하지 않았고 AI 평가를 지나지 않은 지원자에게만 응시 링크를 만든다', () => {
  const stages = ['서류', '과제', 'AI 평가', '면접', '합격', '불합격'];
  const find = (inviteId: string | null) =>
    stages.filter((stage) => canInvite({ stage, inviteId }, stages));

  expect(find(null)).toEqual(['서류', '과제', 'AI 평가']);
  expect(find('invite')).toEqual([]);
  expect(canInvite({ stage: '서류', inviteId: null }, ['서류', '합격'])).toBe(
    false,
  );
});
