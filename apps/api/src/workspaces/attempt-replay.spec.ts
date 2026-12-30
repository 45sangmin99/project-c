import { expect, test, vi } from 'vitest';
import { pairTurns, coachingTurns } from './attempt-replay.js';
import { WorkspaceAnalysisService } from './workspace-analysis.service.js';
import type { WorkspaceStore } from './workspace-store.js';
import type { WorkspaceStorage } from './workspace-storage.js';
import type { WorkspaceEvents } from './workspace-events.js';

test('요청 ID로만 연결하고 담당자 대화와 고아 응답은 제외한다', () => {
  expect(
    pairTurns([
      { role: 'user', requestId: '1', text: '질문 A' },
      { role: 'staff', requestId: '1', text: '담당자' },
      { role: 'user', requestId: '2', text: '질문 B' },
      { role: 'agent', requestId: '1', text: '답변 A' },
      { role: 'agent', requestId: '3', text: '다른 답변' },
    ]),
  ).toEqual({
    turns: [
      { prompt: '질문 A', reply: '답변 A' },
      { prompt: '질문 B', reply: '' },
    ],
    partial: true,
  });
});
test('민감 정보는 코치 입력에서 제외하고 원래 순번은 유지한다', () => {
  expect(
    coachingTurns([
      { prompt: 'password=123', reply: '답변' },
      { prompt: '동시 신청을 확인해 줘', reply: 'secret=123' },
    ]),
  ).toEqual([{ turn: 2, prompt: '동시 신청을 확인해 줘', reply: '' }]);
});
test('소유권과 제출 상태를 확인하기 전에 대화 기록을 읽지 않는다', async () => {
  const owned = vi
    .fn()
    .mockRejectedValueOnce(new Error('권한 없음'))
    .mockResolvedValueOnce({ state: 'RUNNING' });
  const conversation = vi.fn();
  const service = new WorkspaceAnalysisService(
    { owned } as unknown as WorkspaceStore,
    {} as WorkspaceStorage,
    { conversation } as unknown as WorkspaceEvents,
  );
  await expect(service.replay('other', 'one')).rejects.toThrow('권한 없음');
  await expect(service.replay('owner', 'one')).rejects.toThrow();
  expect(conversation).not.toHaveBeenCalled();
});
