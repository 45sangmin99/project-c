import { expect, test, vi } from 'vitest';
import { browserActions, type BrowserActions } from '@project-c/contracts';
import { actionQueue } from './browser-evidence';
import { changedCharacters } from '../practice/editor-evidence';

test('재전송은 같은 식별자를 쓰고 후속 조작이 앞서지 않는다', async () => {
  const send = vi
    .fn(async (_batch: BrowserActions) => undefined)
    .mockRejectedValueOnce(Error('offline'));
  const q = actionQueue(send);
  q.add({ action: 'paste', characters: 5, slot: 1 });
  await expect(q.flush()).rejects.toThrow('offline');
  q.add({ action: 'edit.end', added: 4, removed: 2, slot: 1 });
  await Promise.all([q.flush(), q.flush()]);
  expect(send.mock.calls[0][0]).toEqual(send.mock.calls[1][0]);
  expect(send.mock.calls[2][0].actions).toEqual([
    { action: 'edit.end', added: 4, removed: 2, slot: 1 },
  ]);
  expect(send).toHaveBeenCalledTimes(3);
});
test('본문·키 입력·위조한 출처는 웹 조작 형식에 들어가지 않는다', () => {
  for (const extra of [
    { clipboard: 'private' },
    { key: 'A' },
    { actor: 'AI' },
    { sequence: 10 },
    { text: 'secret' },
  ]) {
    expect(
      browserActions.safeParse({
        id: crypto.randomUUID(),
        actions: [{ action: 'paste', characters: 4, ...extra }],
      }).success,
    ).toBe(false);
  }
  expect(changedCharacters('앞가나끝', '앞다끝')).toEqual({
    added: 1,
    removed: 2,
  });
  expect(changedCharacters('원문', '원문')).toEqual({ added: 0, removed: 0 });
});
