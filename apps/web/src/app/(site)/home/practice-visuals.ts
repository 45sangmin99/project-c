import {
  axes,
  type TriangleScores,
} from '../../../components/report/triangle-scores';
import type { PracticeActivity } from '@project-c/contracts';
import type { Practice } from './use-practice';

const MAX_FLOORS = 6;

export const TIERS = [
  { name: '새내기', min: 0 },
  { name: '탐험가', min: 40 },
  { name: '발굴가', min: 60 },
  { name: '수호자', min: 75 },
  { name: '스핑크스', min: 90 },
];

export function skillTier(scores?: TriangleScores) {
  if (!scores) return;
  const average = Math.round(
    axes.reduce((sum, axis) => sum + scores[axis], 0) / axes.length,
  );
  const index = TIERS.findLastIndex((tier) => average >= tier.min);
  return { average, tier: TIERS[index], next: TIERS[index + 1] };
}

export interface TowerMonthData {
  days: { date: string; weekday: string; count: number; floors: number }[];
  total: number;
  activeDays: number;
  perch: string;
}

export function monthlyTowers(
  today: string,
  rows: readonly { submitted?: string }[],
): TowerMonthData {
  const first = new Date(today.slice(0, 7) + '-01T00:00:00Z');
  const last = new Date(
    Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0),
  );
  return towers(first, last.getUTCDate(), today, rows);
}

export function recentTowers(
  today: string,
  rows: readonly { submitted?: string }[],
) {
  const first = new Date(today + 'T00:00:00Z');
  first.setUTCDate(first.getUTCDate() - 6);
  return towers(first, 7, today, rows);
}

function towers(
  first: Date,
  length: number,
  today: string,
  rows: readonly { submitted?: string }[],
): TowerMonthData {
  const start = first.toISOString().slice(0, 10);
  const totals = new Map<string, number>();
  for (const { submitted } of rows) {
    if (submitted && submitted >= start && submitted <= today)
      totals.set(submitted, (totals.get(submitted) ?? 0) + 1);
  }
  const peak = Math.max(0, ...totals.values());
  // 최고 기록이 여섯 층을 초과하면 같은 기간의 모든 탑을 비례해서 줄인다.
  const scale = Math.max(1, peak / MAX_FLOORS);
  const days = Array.from({ length }, (_, index) => {
    const date = new Date(first.getTime() + index * 86400000)
      .toISOString()
      .slice(0, 10);
    const count = totals.get(date) ?? 0;
    return {
      date,
      weekday: '일월화수목금토'[(first.getUTCDay() + index) % 7],
      count,
      floors: Math.min(MAX_FLOORS, Math.ceil(count / scale)),
    };
  });
  return {
    days,
    total: days.reduce((sum, day) => sum + day.count, 0),
    activeDays: days.filter((day) => day.count > 0).length,
    perch: peak
      ? (days.findLast((day) => day.count === peak)?.date ?? today)
      : today,
  };
}

export function submissions(
  rows: readonly Practice[],
  history: PracticeActivity = [],
) {
  // 작업 공간에서 여러 번 푼 문제는 최신 상태 하나와 중복 집계하지 않는다.
  const recorded = new Set(history.map((entry) => entry.problemId));
  return [
    ...history,
    ...rows.flatMap((row) =>
      row.submitted && !recorded.has(row.id)
        ? [
            {
              problemId: row.id,
              submitted: row.submitted,
              scores: row.grade?.scores,
            },
          ]
        : [],
    ),
  ];
}

export function dailyScores(today: string, records: PracticeActivity) {
  const dates = new Map<string, TriangleScores>();
  for (const { submitted, scores } of records) {
    if (scores && submitted <= today && !dates.has(submitted))
      dates.set(submitted, scores);
  }
  return [...dates]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, scores]) => ({ date, scores }));
}

// 월요일부터 일요일까지 일곱 칸에 맞춰 이전 달의 빈칸을 남긴다.
export function calendarLayout(days: TowerMonthData['days']) {
  const start = '월화수목금토일'.indexOf(days[0].weekday);
  const weeks = Math.ceil((start + days.length) / 7);
  return {
    weeks,
    cells: days.map((day, i) => ({
      ...day,
      column: (start + i) % 7,
      week: Math.floor((start + i) / 7),
    })),
  };
}

// 기존 역량표와 같은 세 축에 점수를 놓는다. 각 꼭짓점은 중심에서 점수만큼 멀어진다.
const CENTER = { x: 175, y: 148 };
const RADIUS = 136;
const ROWS = 11;
const STEP = (1.5 * RADIUS) / ROWS;
const WIDTH = (Math.sqrt(3) * RADIUS) / ROWS;
interface Point {
  x: number;
  y: number;
}
interface Brick extends Point {
  axis: keyof TriangleScores;
  tint: number;
  id: number;
  angle: number;
  scale: number;
  damage: 'whole' | 'chipped';
}

export function scoreVertices(scores: TriangleScores): Point[] {
  return axes.map((axis, index) => {
    const angle = (-2 * Math.PI * index) / axes.length;
    const radius = (RADIUS * Math.max(0, Math.min(scores[axis], 100))) / 100;
    return {
      x: CENTER.x + Math.sin(angle) * radius,
      y: CENTER.y - Math.cos(angle) * radius,
    };
  });
}

function cross(a: Point, b: Point, p: Point): number {
  return (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
}

// 점수가 달라져도 같은 돌의 깨진 방향과 크기는 그대로 둔다.
function variation(id: number, seed: number): number {
  const n = Math.imul((id + 1) * 137 + seed * 79, 0x45d9f3b);
  return (Math.imul(n ^ (n >>> 16), 0x45d9f3b) >>> 0) / 2 ** 32;
}

function distance(a: Point, b: Point, p: Point): number {
  return -cross(a, b, p) / (Math.hypot(b.x - a.x, b.y - a.y) || 1);
}

export function pyramidBlocks(scores: TriangleScores): Brick[] {
  const [top, left, right] = scoreVertices(scores);
  const wall: Brick[] = [];

  const peak = Math.max(...axes.map((axis) => scores[axis]));
  if (peak === 0) return wall;

  let previous: number[] = [];
  for (let row = 0; row < ROWS; row++) {
    const current: number[] = [];
    for (let col = 0; col <= row; col++) {
      const id = (row * (row + 1)) / 2 + col;
      const x = CENTER.x + (col - row / 2) * WIDTH;
      const y = CENTER.y - RADIUS + (row + 0.5) * STEP;
      const point = { x, y };
      const side = x < CENTER.x ? -1 : 1;
      // 세 꼭짓점까지의 거리로 각 돌이 어느 영역에 속하는지 구한다.
      const toBase = ROWS - 1 - Math.max(col, row - col);
      const axis = row <= toBase ? '기술' : side < 0 ? '의도' : '인지';
      const depth = Math.min(row, toBase);
      const score = scores[axis];
      const gap = (peak - score) / 100;
      const noise = variation(id, 1);
      const tilt = variation(id, 2) - 0.5;
      const slope = Math.min(
        distance(top, left, point),
        distance(right, top, point),
      );
      const edge = Math.min(slope, distance(left, right, point));
      // 점수 삼각형 둘레에 걸친 돌은 일부 남긴다. 낮은 꼭짓점에서는
      // 안쪽 돌까지 흔들리고, 반대쪽 모서리는 최대한 원형을 유지한다.
      const loss = (100 - score) / 100;
      const reach = Math.max(0, loss * 6 - 0.7) + Math.min(1.75, gap * 9);
      const rim = depth + noise * 0.95 - reach;
      const support = previous.some(
        (index) => index + (index < (row - 1) / 2 ? 1 : 0) === col,
      );
      const standing = rim >= 0 && edge > -(noise * 10 + 12);
      // 두 점수가 0이면 삼각형이 선으로 좁아져도 세 끝돌을 받치는 중심부는 남긴다.
      const core = row >= ROWS - 2 && Math.abs(x - CENTER.x) <= WIDTH + 0.01;
      if (standing || support || core) {
        current.push(col);
        const worn = loss > 0 && (!standing || rim < 0.35 || edge < -4);
        const broken =
          worn && (rim < 0.65 || slope < -7 || (!standing && noise < 0.55));
        wall.push({
          id,
          axis,
          tint: 0,
          x: x + (worn ? tilt * 6 : tilt * 0.65),
          y: y + (worn ? noise * 3 : 0),
          angle: worn ? tilt * (broken ? 46 : 17) : tilt * 1.6,
          scale: broken ? 0.97 : 1,
          damage: broken ? 'chipped' : 'whole',
        });
        continue;
      }
    }
    previous = current;
  }
  // 엇갈려 쌓인 벽돌은 왼쪽, 오른쪽, 위아래 두 개씩 최대 여섯 개와 맞닿는다.
  // 비어 있는 자리에 접한 돌이 새 테두리이며 두 칸 안쪽부터는 원래 벽돌색을 유지한다.
  const distanceBetween = (a: Brick, b: Brick) =>
    Math.hypot(a.x - b.x, a.y - b.y) / WIDTH;
  const outline = wall.filter(
    (stone) =>
      wall.filter((other) => distanceBetween(stone, other) < 1.35).length < 7,
  );

  const tips = axes.map((axis, index) => {
    const angle = (-2 * Math.PI * index) / 3;
    const projection = (stone: Brick) =>
      Math.sin(angle) * (stone.x - CENTER.x) -
      Math.cos(angle) * (stone.y - CENTER.y);
    return {
      axis,
      tip: wall.reduce((best, stone) =>
        projection(stone) > projection(best) ? stone : best,
      ),
    };
  });
  for (const stone of wall) {
    const inset = Math.min(
      ...outline.map((other) => distanceBetween(stone, other)),
    );
    const { axis, tip } = tips.reduce((best, t) =>
      distanceBetween(t.tip, stone) < distanceBetween(best.tip, stone)
        ? t
        : best,
    );
    stone.axis = axis;
    stone.tint =
      Math.max(0, 1 - inset / 1.6) *
      Math.max(0.18, 1 - distanceBetween(stone, tip) / 6.1);
  }
  return wall;
}

export function scoreLabel(
  scores: TriangleScores,
  axis: keyof TriangleScores,
): string {
  const values = axes.map((key) => scores[key]);
  const best = Math.max(...values);
  const lowest = Math.min(...values);
  if (best === lowest) return '';
  if (scores[axis] === best) return '강점';
  if (scores[axis] === lowest) return '보완';
  return '';
}
