import { describe, expect, it } from 'vitest';
import {
  type FileAction,
  isDirty,
  type OpenFiles,
  reduceFiles,
} from './open-files';

const run = (...actions: FileAction[]) =>
  actions.reduce<OpenFiles>(reduceFiles, {});
const opened: FileAction[] = [
  { type: 'read', path: 'a', id: '1' },
  { type: 'loaded', id: '1', text: '처음' },
];

describe('연 파일', () => {
  it('고치면 저장 전이 되고 저장이 끝나야 풀린다', () => {
    const editing = run(...opened, { type: 'edit', path: 'a', text: '고침' });
    expect(isDirty(editing.a)).toBe(true);
    const writing = reduceFiles(editing, { type: 'write', path: 'a', id: '2' });
    expect(isDirty(writing.a)).toBe(true);
    // 저장하는 동안 더 쓴 글은 저장되지 않은 것으로 남는다.
    const more = reduceFiles(writing, { type: 'edit', path: 'a', text: '더' });
    const saved = reduceFiles(more, { type: 'saved', id: '2' });
    expect(saved.a).toMatchObject({ saved: '고침', text: '더' });
    expect(isDirty(saved.a)).toBe(true);
  });

  it('고치지 않은 파일은 밖에서 바뀐 내용으로 바꾸고, 고치던 파일은 덮지 않고 알린다', () => {
    const again: FileAction[] = [
      { type: 'read', path: 'a', id: '3' },
      { type: 'loaded', id: '3', text: '밖' },
    ];
    expect(run(...opened, ...again).a.text).toBe('밖');
    const kept = run(
      ...opened,
      { type: 'edit', path: 'a', text: '내 것' },
      ...again,
    );
    expect(kept.a).toMatchObject({ text: '내 것', outside: '밖' });
    expect(
      reduceFiles(kept, { type: 'take-outside', path: 'a' }).a,
    ).toMatchObject({ text: '밖', saved: '밖', outside: undefined });
    const mine = reduceFiles(kept, { type: 'keep-mine', path: 'a' });
    expect(isDirty(mine.a)).toBe(true);
    expect(mine.a.outside).toBeUndefined();
  });

  it('늦게 온 예전 답은 버린다', () => {
    const files = run(
      { type: 'read', path: 'a', id: '1' },
      { type: 'read', path: 'a', id: '2' },
      { type: 'loaded', id: '1', text: '옛것' },
    );
    expect(files.a.status).toBe('loading');
  });

  it('실패한 요청을 번호로 찾고, 번호가 없으면 기다리는 것이 하나일 때만 짝짓는다', () => {
    const waiting = run(
      { type: 'read', path: 'a', id: '1' },
      { type: 'read', path: 'b', id: '2' },
    );
    const failed = reduceFiles(waiting, {
      type: 'failed',
      id: '2',
      error: '큼',
    });
    expect(failed.b).toMatchObject({ status: 'failed', error: '큼' });
    expect(reduceFiles(waiting, { type: 'failed', error: '큼' })).toBe(waiting);
    expect(
      reduceFiles(failed, { type: 'failed', error: '없음' }).a.status,
    ).toBe('failed');
  });

  it('새 파일은 비어 있어도 저장 전이다', () => {
    expect(isDirty(run({ type: 'create', path: 'new' }).new)).toBe(true);
  });
});
