import { describe, expect, it } from 'vitest';
import { DEFAULTS, INITIAL, moveApp, readLayout } from './preferences';

describe('게임 실습 작업 환경', () => {
  it('숨긴 앱과 원래 목록을 바꾸지 않고 Dock 순서만 변경한다', () => {
    const pinned = moveApp(['agent', 'chat', 'claude'], 'claude', 0);
    expect(pinned).toEqual(['claude', 'agent', 'chat']);
    expect(moveApp(pinned, 'files', 0)).toEqual(pinned);
    expect(moveApp(pinned, 'claude', 2)).toEqual(['agent', 'chat', 'claude']);
    expect(pinned[0]).toBe('claude');
  });
  it('고정한 시작 화면을 마지막 창보다 우선시하고 빈 화면도 허용한다', () => {
    const last = [{ id: 'brief' }];
    const startup = [
      { id: 'chat', position: 'right', isDirect: false },
      { id: 'sheet', position: 'left', file: 'trades.csv' },
    ];
    const preferences = { ...DEFAULTS, preferred: 'claude', startup };
    const saved = readLayout(JSON.stringify({ last, preferences }));
    expect(saved).toEqual({ preferences, stack: startup });
    expect(
      readLayout(JSON.stringify({ last, preferences: DEFAULTS })).stack,
    ).toEqual(last);
    expect(
      readLayout(
        JSON.stringify({ last, preferences: { ...preferences, startup: [] } }),
      ).stack,
    ).toEqual([]);
  });
  it('잘못된 설정과 중복된 창은 기본 배치로 복구한다', () => {
    const fallback = { preferences: DEFAULTS, stack: INITIAL };
    expect(readLayout('{')).toEqual(fallback);
    expect(
      readLayout(
        JSON.stringify({
          preferences: DEFAULTS,
          last: [{ id: 'chat' }, { id: 'chat' }],
        }),
      ),
    ).toEqual(fallback);
    expect(
      readLayout(
        JSON.stringify({
          preferences: { ...DEFAULTS, pinned: ['missing'] },
          last: [],
        }),
      ),
    ).toEqual(fallback);
  });
});
