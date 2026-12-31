import { expect, test, vi } from 'vitest';
import { workspaceInput, type WorkspaceInput } from '@project-c/contracts';
import { answerStorage } from './answer-storage';

const report = { path: 'report.md', text: '결과' };
const csv = { path: 'corrected.csv', text: 'A,5' };
function connection() {
  const events: WorkspaceInput[] = [];
  const storage = answerStorage((event) => {
    events.push(workspaceInput.parse(event));
    return true;
  });
  function receipt(i: number) {
    const event = events[i];
    if (event.type !== 'file.read' && event.type !== 'file.write')
      throw new Error('파일 요청만 허용');
    return { path: event.data.path, requestId: event.requestId };
  }
  return { events, storage, receipt };
}
test('다른 경로, 이전 응답, 읽기 응답으로 제출을 확정하지 않는다', async () => {
  const { events, storage, receipt } = connection();
  const done = vi.fn();
  const complete = storage.save([report, csv]).then(done);
  await Promise.resolve();
  storage.receive({ ...receipt(0), path: csv.path });
  storage.receive({ ...receipt(0), text: '초안' });
  expect(events).toHaveLength(1);
  storage.receive(receipt(0));
  await Promise.resolve();
  expect(receipt(1).path).toBe(csv.path);
  storage.receive(receipt(0));
  expect(done).not.toHaveBeenCalled();
  storage.receive(receipt(1));
  await complete;
  expect(done).toHaveBeenCalledOnce();
  await storage.save([report, csv]);
  expect(events).toHaveLength(2);
});
test('저장 중 연결이 끊기면 실패하고 다시 연결한 뒤 최신 값으로 재시도한다', async () => {
  const { events, storage, receipt } = connection();
  const first = storage.save([report]);
  await Promise.resolve();
  storage.disconnect();
  await expect(first).rejects.toThrow();
  const next = storage.save([{ ...report, text: '마지막 답안' }]);
  await Promise.resolve();
  expect(events[1].data).toEqual({ ...report, text: '마지막 답안' });
  storage.receive(receipt(1));
  await next;
});
test('복원 시 등록된 답안 파일만 읽고 빈 파일은 빈 답안으로 유지한다', async () => {
  const { storage, receipt } = connection();
  const next = storage.restore([report.path, csv.path]);
  await Promise.resolve();
  storage.receive({ ...receipt(0), text: '보고서' });
  await Promise.resolve();
  storage.receive({ ...receipt(1), text: '' });
  expect(await next).toEqual([
    { path: report.path, text: '보고서' },
    { path: csv.path, text: '' },
  ]);
});
test('확인이 오지 않으면 제출로 넘어가지 않고 저장 실패를 알린다', async () => {
  vi.useFakeTimers();
  try {
    const { storage } = connection();
    const waiting = expect(storage.save([report])).rejects.toThrow();
    await vi.advanceTimersByTimeAsync(10001);
    await waiting;
  } finally {
    vi.useRealTimers();
  }
});
