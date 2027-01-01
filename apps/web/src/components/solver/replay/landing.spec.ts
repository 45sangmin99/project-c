import { describe, expect, it } from 'vitest';
import { activeTurn, landingScores, replayPosition } from './landing';

describe('랜딩 풀이 복기', () => {
  it('일반 판정은 1~2점, 강조 판정은 큰 폭으로 반영하고 마지막에 반올림한 총점과 맞춘다', () => {
    const marks = ['!', '✓', '?!', '!!', '??'] as const;
    const scores = landingScores(
      marks.map((mark) => ({ mark })),
      74.67,
    );
    expect(scores.map((s) => s.change)).toEqual([2, 1, -1, 25, -20]);
    expect(scores.map((s) => s.total)).toEqual([70, 71, 70, 95, 75]);
  });

  it('두 강조 지점에 도착한 뒤에만 강조하고 확대가 끝날 때까지 멈춘다', () => {
    for (const [time, turn] of [
      [3100, 6],
      [9150, 13],
    ]) {
      expect(activeTurn(replayPosition(time - 1))).toBe(turn - 1);
      expect(replayPosition(time)).toBe(turn);
      expect(replayPosition(time + 2350)).toBe(turn);
    }
  });

  it('낮은 프레임 속도에서도 16개 프롬프트를 순서대로 한 번씩 거친다', () => {
    const seen: number[] = [];
    let previous = 1;
    for (let ms = 0; ms < 15000; ms += 80) {
      const position = replayPosition(ms);
      expect(position).toBeGreaterThanOrEqual(previous);
      const current = activeTurn(position);
      if (current !== seen.at(-1)) seen.push(current);
      previous = position;
    }
    expect(seen).toEqual(Array.from({ length: 16 }, (_, i) => i + 1));
    expect(previous).toBe(16);
  });
});
