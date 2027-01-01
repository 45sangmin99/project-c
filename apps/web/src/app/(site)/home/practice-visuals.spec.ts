import { expect, it } from 'vitest';
import {
  calendarLayout,
  dailyScores,
  recentTowers,
  submissions,
  skillTier,
  monthlyTowers,
  pyramidBlocks,
  scoreLabel,
  scoreVertices,
} from './practice-visuals';
import { samplePractice } from './sample-practice';

it('티어는 세 점수의 반올림 평균으로 정하고 미평가와 0점은 구분한다', () => {
  expect(skillTier()).toBeUndefined();
  for (const [points, tier] of [
    [0, '새내기'],
    [40, '탐험가'],
    [60, '발굴가'],
    [75, '수호자'],
    [90, '스핑크스'],
  ] as const) {
    expect(
      skillTier({ 기술: points, 의도: points, 인지: points })?.tier.name,
    ).toBe(tier);
  }
  expect(skillTier({ 기술: 89, 의도: 84, 인지: 72 })).toMatchObject({
    average: 82,
    next: { min: 90 },
  });
});

it('최근 7일은 연말을 넘어 오늘까지 세고 월간 통계는 이번 달만 센다', () => {
  const rows = [
    '2026-12-26',
    '2026-12-27',
    '2027-01-01',
    '2027-01-02',
    '2027-01-03',
  ].map((submitted) => ({ submitted }));
  const week = recentTowers('2027-01-02', rows);
  expect(week.days.map((day) => day.count)).toEqual([1, 0, 0, 0, 0, 1, 1]);
  expect(week.days[0]).toMatchObject({ date: '2026-12-27', weekday: '일' });
  expect(week.perch).toBe('2027-01-02');
  expect(monthlyTowers('2027-01-02', rows).total).toBe(2);
});

it('반복 제출은 모두 세되 같은 날의 최신 평가만 그래프에 남긴다', () => {
  const latest = { 기술: 96, 의도: 80, 인지: 0 };
  const first = { 기술: 62, 의도: 76, 인지: 45 };
  const rows = submissions(
    [
      { id: 'a', submitted: '2026-12-09' },
      { id: 'b', submitted: '2026-12-01' },
    ],
    [
      { problemId: 'a', submitted: '2026-12-09' },
      { problemId: 'a', submitted: '2026-12-09', scores: latest },
      { problemId: 'a', submitted: '2026-12-09', scores: first },
      { problemId: 'a', submitted: '2026-12-04', scores: first },
    ],
  );
  expect(monthlyTowers('2026-12-09', rows)).toMatchObject({
    total: 5,
    activeDays: 3,
  });
  expect(dailyScores('2026-12-09', rows)).toEqual([
    { date: '2026-12-04', scores: first },
    { date: '2026-12-09', scores: latest },
  ]);
  expect(dailyScores('2026-12-01', rows)).toEqual([]);
});

it('현재 월의 오늘까지 세고 동점이면 최근 날짜에 앉는다', () => {
  const rows = [
    '2026-12-31',
    '2027-01-01',
    '2027-01-01',
    '2027-01-03',
    '2027-01-03',
    '2027-01-04',
    '2027-02-01',
  ].map((submitted) => ({ submitted }));
  const month = monthlyTowers('2027-01-03', rows);
  expect(month.days).toHaveLength(31);
  expect(month.days.slice(0, 4).map((day) => day.count)).toEqual([2, 0, 2, 0]);
  expect(month).toMatchObject({ total: 4, activeDays: 2, perch: '2027-01-03' });
});

it('윤년의 2월 말일을 포함하고 기록이 없으면 오늘의 빈 땅에 앉는다', () => {
  const month = monthlyTowers('2024-02-29', [{}]);
  expect(month.days).toHaveLength(29);
  expect(month.days.at(-1)).toMatchObject({ weekday: '목', floors: 0 });
  expect(month.perch).toBe('2024-02-29');
  expect(monthlyTowers('2025-02-14', []).days).toHaveLength(28);
});

it('여섯 층을 넘기면 높이만 비례해서 줄이고 제출 수는 유지한다', () => {
  const month = monthlyTowers(
    '2026-12-31',
    Array.from({ length: 18 }, (_, i) => ({
      submitted: i < 12 ? '2026-12-28' : '2026-12-29',
    })),
  );
  expect(month.days.slice(-4).map((day) => day.floors)).toEqual([6, 3, 0, 0]);
  expect(month.total).toBe(18);
});

it('월간 예시에는 제출한 날과 쉬는 날이 섞여 있고 미래의 제출은 생성하지 않는다', () => {
  const date = '2026-12-31';
  expect(monthlyTowers(date, samplePractice(date))).toMatchObject({
    total: 63,
    activeDays: 25,
    perch: '2026-12-24',
  });
  expect(
    samplePractice('2026-12-02').filter((row) => row.submitted),
  ).toHaveLength(2);
});

const perfect = { 기술: 100, 의도: 100, 인지: 100 };
it('역량 축은 위쪽 기술, 왼쪽 의도, 오른쪽 인지 순서이며 한 축만 줄이면 해당 꼭짓점만 이동한다', () => {
  const [top, left, right] = scoreVertices(perfect);
  expect(top.y).toBeLessThan(left.y);
  expect(left.x).toBeLessThan(top.x);
  expect(right.x).toBeGreaterThan(top.x);
  expect(scoreVertices({ ...perfect, 의도: 0 })).toEqual([
    top,
    { x: 175, y: 148 },
    right,
  ]);
});

it('만점은 온전하고, 낮은 점수에 해당하는 모서리의 돌이 떨어진다', () => {
  const all = pyramidBlocks(perfect);
  expect(all.every((stone) => stone.damage === 'whole')).toBe(true);
  for (const [axis, id] of [
    ['기술', 0],
    ['의도', 55],
    ['인지', 65],
  ] as const) {
    const blocks = pyramidBlocks({ ...perfect, [axis]: 0 });
    expect(blocks.some((stone) => stone.id === id)).toBe(false);
    expect(blocks.length).toBeLessThan(all.length);
    expect(
      blocks.some((stone) => stone.axis === axis && stone.tint === 1),
    ).toBe(true);
  }
  expect(pyramidBlocks({ 기술: 0, 의도: 0, 인지: 0 })).toHaveLength(0);
});
it('두 축이 0점이어도 남은 점수와 세 가지 색이 사라지지 않는다', () => {
  for (const axis of ['기술', '의도', '인지']) {
    const blocks = pyramidBlocks({ 기술: 0, 의도: 0, 인지: 0, [axis]: 100 });
    expect(new Set(blocks.map((block) => block.axis)).size).toBe(3);
  }
});

it('붕괴 뒤에도 세 끝은 색을 유지하고 중심 돌은 원래 색이다', () => {
  const blocks = pyramidBlocks({ 기술: 89, 의도: 84, 인지: 72 });
  expect(
    blocks
      .filter((block) => block.tint === 1)
      .map((block) => block.axis)
      .sort(),
  ).toEqual(['기술', '의도', '인지']);
  expect(blocks.find((block) => block.id === 24)?.tint).toBe(0);
});
it('월요일 기준 달력의 주차와 요일을 계산한다', () => {
  const layout = calendarLayout(monthlyTowers('2026-12-31', []).days);
  expect(layout.weeks).toBe(5);
  expect(layout.cells[0]).toMatchObject({ column: 1, week: 0 });
  expect(layout.cells.at(-1)).toMatchObject({ column: 3, week: 4 });
  expect(calendarLayout(monthlyTowers('2026-03-31', []).days).weeks).toBe(6);
});
it('동점인 영역은 같은 평가를 받고 전부 같으면 강점과 보완을 나누지 않는다', () => {
  expect(scoreLabel(perfect, '기술')).toBe('');
  const scores = { 기술: 86, 의도: 86, 인지: 74 };
  expect(scoreLabel(scores, '기술')).toBe('강점');
  expect(scoreLabel(scores, '의도')).toBe('강점');
  expect(scoreLabel(scores, '인지')).toBe('보완');
});
