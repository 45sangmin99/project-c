import { describe, expect, it } from 'vitest';
import { foldTransition, genieEdge, stripCount } from './genie';

const DOCK = { left: 525, top: 817, width: 56, height: 56 };

describe.each([
  { left: 330, top: 220, width: 780, height: 408 },
  { left: 120, top: 628, width: 552, height: 160 },
  { left: 696, top: 148, width: 624, height: 640 },
])('Dock에서 창까지 $width × $height', (frame) => {
  it('아이콘 안에서 시작해 목표 창의 상단과 하단에 정확히 맞는다', () => {
    const start = genieEdge(DOCK, frame, 0, 0);
    expect(start.left).toBe(DOCK.left);
    expect(start.width).toBe(DOCK.width);
    expect(start.top).toBeGreaterThan(DOCK.top);
    expect(genieEdge(DOCK, frame, 0, 1).top).toBeLessThan(
      DOCK.top + DOCK.height,
    );
    expect(genieEdge(DOCK, frame, 1, 0)).toEqual({
      left: frame.left,
      top: frame.top,
      width: frame.width,
    });
    expect(genieEdge(DOCK, frame, 1, 1).top).toBeCloseTo(
      frame.top + frame.height,
    );
  });

  it('위쪽이 먼저 펼쳐지고 역방향에서는 아래쪽이 먼저 좁아진다', () => {
    const top = genieEdge(DOCK, frame, 0.5, 0);
    const bottom = genieEdge(DOCK, frame, 0.5, 1);
    expect(top.width).toBeGreaterThan(bottom.width);
    for (let i = 0; i <= 105; i++) {
      const first = genieEdge(DOCK, frame, i / 100, 0);
      const last = genieEdge(DOCK, frame, i / 100, 1);
      expect(last.top).toBeGreaterThan(first.top);
      expect(last.width).toBeGreaterThan(0);
    }
  });
});

it('열기와 최소화는 중간 구간에서 가속하고 끝에 감속한다', () => {
  const open = foldTransition(0, true, 0);
  const close = foldTransition(1, false, 0);
  expect(open.duration).toBeCloseTo(0.44);
  expect(close.duration).toBeCloseTo(0.36);
  const frame = { left: 280, top: 64, width: 780, height: 640 };
  const start = genieEdge(DOCK, frame, 0, 0).top;
  function travelled(seconds: number) {
    const top = genieEdge(
      DOCK,
      frame,
      open.ease(seconds / open.duration),
      0,
    ).top;
    return (start - top) / (start - frame.top);
  }
  expect(travelled(0.12)).toBeGreaterThan(0.55);
  expect(travelled(0.12)).toBeLessThan(0.7);
  expect(travelled(0.2)).toBeLessThan(0.95);
  expect(travelled(0.3)).toBeGreaterThan(0.95);
  expect(travelled(open.duration)).toBeCloseTo(1);
  expect(close.ease(0.5)).toBeCloseTo(open.ease(0.5));
});

it('되돌릴 때 현재 위치와 속도를 이어받고 남은 거리에 맞춰 시간을 줄인다', () => {
  for (const opening of [true, false]) {
    const from = 0.5;
    const velocity = opening ? -1.5 : 1.5;
    const { duration, ease } = foldTransition(from, opening, velocity);
    const target = opening ? 1 : 0;
    const position = (t: number) => from + (target - from) * ease(t);
    expect(duration).toBeLessThan(
      foldTransition(1 - target, opening, 0).duration,
    );
    expect(position(0)).toBeCloseTo(from);
    expect((position(0.005) - from) / (0.005 * duration)).toBeCloseTo(
      velocity,
      0,
    );
    for (let i = 0; i <= 100; i++) {
      expect(position(i / 100)).toBeGreaterThanOrEqual(0);
      expect(position(i / 100)).toBeLessThanOrEqual(1);
    }
    expect(position(1)).toBeCloseTo(target);
    expect(foldTransition(target, opening, 0).duration).toBe(0);
  }
});

it('전체 창 전환에서는 복제할 조각 수를 제한하고 단독 전환은 곡선을 유지한다', () => {
  expect(stripCount(1)).toBe(5);
  expect(stripCount(9)).toBe(1);
  for (let n = 2; n <= 9; n++) {
    expect(stripCount(n)).toBeGreaterThanOrEqual(1);
    expect(stripCount(n) * n).toBeLessThanOrEqual(10);
  }
});
