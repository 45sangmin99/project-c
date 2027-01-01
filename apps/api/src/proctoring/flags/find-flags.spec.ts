import type { FaceCounts, HeadYaws } from '@project-c/contracts';
import { expect, test } from 'vitest';
import {
  type CameraSegment,
  createFaceSpans,
  findUncheckedFaces,
} from './face-spans.js';
import {
  type BrowserEvent,
  DEFAULT_THRESHOLDS,
  type FlagFacts,
  findFlags,
  getPeriod,
} from './find-flags.js';

const START = Date.parse('2026-12-26T09:00:00.000Z');
const at = (seconds: number) => new Date(START + seconds * 1000);

function createFacts(changes: Partial<FlagFacts>): FlagFacts {
  return {
    startedAt: at(0),
    endedAt: at(600),
    now: at(700),
    events: [],
    cameraSegments: [],
    gaps: [],
    ...changes,
  };
}

/** 장면을 [종류, 시작한 초, 끝난 초]로 줄인다. */
function find(changes: Partial<FlagFacts>, thresholds = DEFAULT_THRESHOLDS) {
  return findFlags(createFacts(changes), thresholds).map((flag) => [
    flag.type,
    (Date.parse(flag.startedAt) - START) / 1000,
    (Date.parse(flag.endedAt) - START) / 1000,
  ]);
}

const left = (start: number, end: number | null): BrowserEvent => ({
  type: 'window-left',
  startedAt: at(start),
  endedAt: end === null ? null : at(end),
});

const segment = (
  start: number,
  faceCounts: Readonly<FaceCounts> | null,
  {
    duration = 10,
    similarity = null,
    yaws = null,
  }: {
    duration?: number;
    similarity?: number | null;
    yaws?: Readonly<HeadYaws> | null;
  } = {},
): CameraSegment => ({
  startedAt: at(start),
  durationMs: Math.round(duration * 1000),
  faceCounts,
  faceSimilarity: similarity,
  headYaws: yaws,
});

const repeat = (count: number, length: number): number[] =>
  Array.from({ length }, () => count);

function findUnchecked(cameraSegments: readonly CameraSegment[]) {
  const period = getPeriod(createFacts({}));
  return findUncheckedFaces(
    cameraSegments,
    createFaceSpans(cameraSegments, period),
    period,
  ).map(({ startedAt, endedAt }) => [
    (Date.parse(startedAt) - START) / 1000,
    (Date.parse(endedAt) - START) / 1000,
  ]);
}

test('3초 넘게 작업 화면을 벗어나야 장면이 된다', () => {
  expect(find({ events: [left(10, 12.999)] })).toEqual([]);
  expect(find({ events: [left(10, 13)] })).toEqual([]);
  expect(find({ events: [left(10, 13.001)] })).toEqual([
    ['window-left', 10, 13.001],
  ]);
});

test('돌아온 시각을 받지 못했으면 시험이 끝날 때까지 벗어난 것으로 본다', () => {
  expect(find({ events: [left(590, null)] })).toEqual([
    ['window-left', 590, 600],
  ]);
  // 끝나기 직전에 벗어났으면 시험 안의 시간만 센다.
  expect(find({ events: [left(598, null)] })).toEqual([]);
  expect(find({ events: [left(598, 610)] })).toEqual([]);
  expect(find({ events: [left(601, 610)] })).toEqual([]);
});

test('벗어난 채로 창을 닫아도 장면이 되고, 영상이 있는 데까지만 보여 준다', () => {
  const cameraSegments = [segment(0, repeat(1, 10))];
  const facts = { endedAt: null, cameraSegments };
  expect(find({ ...facts, events: [left(7, null)] })).toEqual([
    ['window-left', 7, 10],
  ]);
  expect(find({ ...facts, events: [left(12, null)] })).toEqual([
    ['window-left', 12, 12],
  ]);
  expect(find({ ...facts, now: at(15), events: [left(12, null)] })).toEqual([]);
});

test('모니터는 연결되면 바로 장면이 된다', () => {
  const added = { type: 'monitor-added', startedAt: at(20) } as const;
  expect(find({ events: [{ ...added, endedAt: at(20) }] })).toEqual([
    ['monitor-added', 20, 20],
  ]);
  expect(find({ events: [{ ...added, endedAt: null }] })).toEqual([
    ['monitor-added', 20, 600],
  ]);
});

test('5초 넘게 얼굴이 없어야 장면이 된다', () => {
  const absent = (seconds: number) =>
    find({
      cameraSegments: [
        segment(0, [...repeat(1, 5), ...repeat(0, seconds), 1], {
          duration: 6 + seconds,
        }),
      ],
    });
  expect(absent(4)).toEqual([]);
  expect(absent(5)).toEqual([]);
  expect(absent(6)).toEqual([['no-face', 5, 11]]);
});

test('3초 넘게 두 명 이상이어야 장면이 된다', () => {
  const crowded = (counts: number[]) =>
    find({ cameraSegments: [segment(0, [1, ...counts, 1])] });
  expect(crowded([2, 2])).toEqual([]);
  expect(crowded([2, 2, 2])).toEqual([]);
  expect(crowded([2, 3, 2, 2])).toEqual([['multiple-faces', 1, 5]]);
  expect(crowded([2, 2, 1, 2, 2])).toEqual([]);
});

test('조각에 걸친 장면을 하나로 잇고, 겹친 시간을 두 번 세지 않는다', () => {
  const pair = [
    segment(0, [...repeat(1, 4), ...repeat(0, 6)], { duration: 10.05 }),
    segment(10, [...repeat(0, 5), ...repeat(1, 5)]),
  ];
  expect(find({ cameraSegments: pair })).toEqual([['no-face', 4, 15]]);

  // 두 조각이 6초 겹친다. 따로 세면 3초와 4초를 더해 7초지만 실제로는 5초다.
  const overlapped = [
    segment(0, [...repeat(1, 3), ...repeat(0, 3), ...repeat(1, 4)]),
    segment(4, [...repeat(0, 4), ...repeat(1, 6)]),
  ];
  expect(find({ cameraSegments: overlapped })).toEqual([]);
});

test('겹친 구간의 얼굴 수가 다르면 나중에 시작한 조각을 따르고, 그 조각이 먼저 끝나면 앞의 조각으로 돌아간다', () => {
  const long = segment(0, repeat(0, 30), { duration: 30 });
  const short = segment(12, [1, 1], { duration: 2 });
  expect(find({ cameraSegments: [long, short] })).toEqual([
    ['no-face', 0, 12],
    ['no-face', 14, 30],
  ]);
});

test('조각을 받은 순서가 달라도 결과가 같다', () => {
  const segments = [
    segment(0, [...repeat(1, 8), 0, 0]),
    segment(10, repeat(0, 10)),
    segment(20, [0, 0, 2, 2, 2, 2, 1, 1, 1, 1]),
  ];
  const expected = [
    ['no-face', 8, 22],
    ['multiple-faces', 22, 26],
  ];
  expect(find({ cameraSegments: segments })).toEqual(expected);
  expect(find({ cameraSegments: segments.toReversed() })).toEqual(expected);

  // 가운데 조각이 아직 오지 않았으면 앞뒤를 잇지 않는다. 늦게 오면 이어진다.
  expect(find({ cameraSegments: [segments[0], segments[2]] })).toEqual([
    ['multiple-faces', 22, 26],
  ]);
});

test('녹화가 끊긴 시간은 얼굴이 없는 시간으로 세지 않는다', () => {
  // 앞뒤로 3초씩 없었고 그 사이 30초는 영상이 없다.
  const cameraSegments = [
    segment(0, [...repeat(1, 7), ...repeat(0, 3)]),
    segment(40, [...repeat(0, 3), ...repeat(1, 7)]),
  ];
  expect(find({ cameraSegments })).toEqual([]);
  // 조각 사이의 짧은 틈은 이어서 보지만 그 시간은 빼고 센다.
  const withShortGap = (absentAfter: number) => [
    segment(0, [...repeat(1, 7), ...repeat(0, 3)]),
    segment(11.5, [...repeat(0, absentAfter), ...repeat(1, 9 - absentAfter)]),
  ];
  expect(find({ cameraSegments: withShortGap(2) })).toEqual([]);
  expect(find({ cameraSegments: withShortGap(3) })).toEqual([
    ['no-face', 7, 14.5],
  ]);
});

test('시작 전 얼굴 사진과 세 번 이어서 다르게 보여야 장면이 된다', () => {
  const compare = (similarities: readonly (number | null)[], gap = 0) =>
    find({
      cameraSegments: similarities.map((similarity, index) =>
        segment(index * (10 + gap), repeat(1, 10), { similarity }),
      ),
    });
  expect(compare([0.7, 0.1, 0.2, 0.7, 0.1])).toEqual([]);
  expect(compare([0.7, 0.1, 0.2, 0.3, 0.7])).toEqual([
    ['different-face', 10, 40],
  ]);
  // 비교하지 못한 조각은 건너뛰되, 1분 넘게 비교하지 못했으면 잇지 않는다.
  expect(compare([0.1, null, 0.1, null, 0.1])).toEqual([
    ['different-face', 0, 50],
  ]);
  expect(compare([0.1, 0.1, 0.1], 61)).toEqual([]);
  // 기준과 같으면 비슷한 것이다.
  expect(compare([0.363, 0.363, 0.363])).toEqual([]);
});

/** 10초마다 하나씩, 그동안 잰 고개의 방향을 넣는다. */
const findTurned = (yaws: readonly Readonly<HeadYaws>[]) =>
  find({
    cameraSegments: yaws.map((values, index) =>
      segment(index * 10, repeat(1, 10), { yaws: values }),
    ),
  });

test('고개가 정면에서 30도 넘게 3초 넘게 돌아가야 장면이 된다', () => {
  const front = repeat(0, 10);
  const turned = (yaw: number, seconds: number) =>
    findTurned([
      front,
      front,
      [0, ...repeat(yaw, seconds), ...repeat(0, 9 - seconds)],
    ]);
  expect(turned(45, 3)).toEqual([]);
  expect(turned(45, 4)).toEqual([['head-turned', 21, 25]]);
  expect(turned(-31, 4)).toEqual([['head-turned', 21, 25]]);
  expect(turned(30, 9)).toEqual([]);
  // 조각에 걸치거나 잠깐 재지 못해도 이어서 본다.
  expect(
    findTurned([
      front,
      [...repeat(0, 7), 45, 45, 45],
      [null, 45, 45, 45, ...repeat(0, 6)],
    ]),
  ).toEqual([['head-turned', 17, 24]]);
  // 얼굴이 여럿이거나 없으면 방향을 모른다.
  expect(findTurned([front, Array<null>(10).fill(null)])).toEqual([]);
});

test('시작한 직후에 옆을 봐도 옆이 정면이 되지 않는다', () => {
  expect(
    findTurned([
      [...repeat(1, 9), -44],
      [...repeat(-44, 8), 1, 1],
      repeat(1, 10),
      [1, 1, 1, ...repeat(-44, 7)],
      [-44, -44, ...repeat(1, 8)],
    ]),
  ).toEqual([
    ['head-turned', 9, 18],
    ['head-turned', 33, 42],
  ]);
});

test('웹캠이 옆에 있으면 자주 보는 방향을 정면으로 보고, 정면은 20도까지만 옮긴다', () => {
  const always = (yaw: number) =>
    Array.from({ length: 6 }, () => repeat(yaw, 10));
  expect(findTurned(always(40))).toEqual([]);
  expect(findTurned(always(51))).toEqual([['head-turned', 0, 60]]);
  // 웹캠의 왼쪽에 있는 화면을 보는 사람에게는 웹캠의 오른쪽이 옆이다.
  expect(findTurned([...always(-20), repeat(15, 10)])).toEqual([
    ['head-turned', 60, 70],
  ]);
  // 내내 옆을 보다가 웹캠을 똑바로 봐도 옆을 본 것이 아니다.
  expect(findTurned([...always(45), repeat(0, 10)])).toEqual([]);
});

test('정면은 앞의 10분으로 정해, 웹캠을 옮기면 따라가고 이미 찾은 장면은 바뀌지 않는다', () => {
  const moved = [
    ...Array.from({ length: 60 }, () => repeat(-15, 10)),
    ...Array.from({ length: 60 }, () => repeat(20, 10)),
  ];
  const findIn = (yaws: readonly Readonly<HeadYaws>[]) =>
    find({
      endedAt: null,
      now: at(3600),
      cameraSegments: yaws.map((values, index) =>
        segment(index * 10, repeat(1, 10), { yaws: values }),
      ),
    });
  const [[type, start, end]] = findIn(moved);
  expect([type, start]).toEqual(['head-turned', 600]);
  // 절반이 새 자리가 되면 그쪽을 정면으로 본다.
  expect(end).toBeGreaterThan(850);
  expect(end).toBeLessThan(950);
  expect(findIn(moved.slice(0, 70))).toEqual([['head-turned', 600, 700]]);
});

test('시험 밖의 시간은 세지 않는다', () => {
  const cameraSegments = [segment(-5, repeat(0, 9), { duration: 9 })];
  expect(find({ cameraSegments })).toEqual([]);
  expect(
    find({ endedAt: at(5), cameraSegments: [segment(0, repeat(0, 10))] }),
  ).toEqual([]);
});

test('얼굴을 세지 못한 때는 얼굴 없음이 아니라 확인하지 못한 구간이다', () => {
  const cameraSegments = [
    segment(0, repeat(1, 10)),
    segment(10, null),
    segment(20, [null, null, null, null, 1, 1, 1, null, 1, 1]),
    segment(30, [...repeat(0, 5), null, null, null, null, null]),
    segment(40, [...repeat(0, 5), ...repeat(1, 5)]),
  ];
  expect(find({ cameraSegments })).toEqual([]);
  expect(findUnchecked(cameraSegments)).toEqual([
    [10, 24],
    [35, 40],
  ]);
});

test('조각의 뒷부분만 세지 못했거나 다른 조각과 겹치면 모르는 구간만 알린다', () => {
  expect(findUnchecked([segment(0, repeat(1, 4))])).toEqual([[4, 10]]);
  expect(findUnchecked([segment(0, null), segment(4, repeat(1, 10))])).toEqual([
    [0, 4],
  ]);
  // 조각 끝의 1초도 안 되는 시간은 알리지 않는다.
  expect(
    findUnchecked([segment(0, repeat(1, 10), { duration: 10.4 })]),
  ).toEqual([]);
});

test('저장한 값이 같아도 기준을 바꾸면 장면이 달라진다', () => {
  const facts = {
    events: [left(10, 15)],
    cameraSegments: [segment(0, repeat(0, 4), { duration: 4 })],
  };
  expect(find(facts)).toEqual([['window-left', 10, 15]]);
  expect(
    find(facts, { ...DEFAULT_THRESHOLDS, windowLeftMs: 6000, noFaceMs: 3000 }),
  ).toEqual([['no-face', 0, 4]]);
});

test('장면의 이름은 종류와 시작 시각으로 만들고 겹치지 않는다', () => {
  const gaps = (['screen', 'phone'] as const).map((channel) => ({
    channel,
    startedAt: at(0).toISOString(),
    endedAt: at(5).toISOString(),
  }));
  const events = [left(10, 15), left(10, 15)];
  expect(
    findFlags(createFacts({ gaps, events })).map(({ key }) => key),
  ).toEqual([
    'recording-gap:screen:2026-12-26T09:00:00.000Z',
    'recording-gap:phone:2026-12-26T09:00:00.000Z',
    'window-left:2026-12-26T09:00:10.000Z',
  ]);
});

/** 되풀이한 장면만 [시작한 초, 끝난 초, 묶은 수]로 줄인다. */
const findRepeated = (changes: Partial<FlagFacts>) =>
  findFlags(createFacts({ endedAt: at(3600), now: at(3600), ...changes }))
    .filter(({ repeats }) => repeats !== null)
    .map(({ startedAt, endedAt, repeats }) => [
      (Date.parse(startedAt) - START) / 1000,
      (Date.parse(endedAt) - START) / 1000,
      repeats?.length,
    ]);

test('짧게 벗어나도 5분 안에 세 번이면 한 장면으로 묶는다', () => {
  const short = (...starts: number[]) => starts.map((s) => left(s, s + 2.9));
  expect(findRepeated({ events: short(0, 100) })).toEqual([]);
  expect(findRepeated({ events: short(0, 100, 290) })).toEqual([[0, 292.9, 3]]);
  // 세 번째가 5분을 넘어서 끝나면 묶지 않는다.
  expect(findRepeated({ events: short(0, 100, 298) })).toEqual([]);
  // 먼저 온 것이 묶이지 않아도 그다음부터 다시 본다.
  expect(findRepeated({ events: short(0, 250, 400, 500) })).toEqual([
    [250, 502.9, 3],
  ]);
  // 1초 이하로 스친 것, 이미 따로 장면이 된 것, 아직 돌아오지 않은 것은 세지 않는다.
  expect(findRepeated({ events: [...short(0, 100), left(150, 151)] })).toEqual(
    [],
  );
  expect(find({ events: [...short(0, 100), left(150, 155)] })).toEqual([
    ['window-left', 150, 155],
  ]);
  expect(
    findRepeated({
      endedAt: null,
      now: at(152),
      events: [...short(0, 100), left(150, null)],
    }),
  ).toEqual([]);
});

test('내내 되풀이하면 5분마다 나누고, 뒤에 더 생겨도 앞의 장면이 바뀌지 않는다', () => {
  const events = Array.from({ length: 20 }, (_, i) => left(i * 60, i * 60 + 2));
  const all = findRepeated({ events });
  expect(all).toEqual([
    [0, 242, 5],
    [300, 542, 5],
    [600, 842, 5],
    [900, 1142, 5],
  ]);
  expect(findRepeated({ events: events.slice(0, 13) })).toEqual([
    ...all.slice(0, 2),
    [600, 722, 3],
  ]);
  expect(findRepeated({ events: events.toReversed() })).toEqual(all);
});

test('짧게 얼굴이 없던 시간이 10분 안에 모두 30초면 묶고, 한 번씩 놓친 것은 세지 않는다', () => {
  /** 30초마다 seconds만큼 얼굴이 없다. */
  const absent = (seconds: number, times: number) =>
    Array.from({ length: times }, (_, i) =>
      segment(i * 30, [...repeat(0, seconds), ...repeat(1, 30 - seconds)], {
        duration: 30,
      }),
    );
  expect(findRepeated({ cameraSegments: absent(5, 5) })).toEqual([]);
  expect(findRepeated({ cameraSegments: absent(5, 6) })).toEqual([[0, 155, 6]]);
  expect(findRepeated({ cameraSegments: absent(1, 60) })).toEqual([]);
});

test('짧게 고개를 돌린 것은 5분 안에 다섯 번이어야 묶는다', () => {
  const turn = (times: number) =>
    Array.from({ length: 12 }, (_, i) =>
      segment(i * 20, repeat(1, 20), {
        duration: 20,
        yaws:
          i < times
            ? [...repeat(0, 10), 45, 45, ...repeat(0, 8)]
            : repeat(0, 20),
      }),
    );
  expect(findRepeated({ cameraSegments: turn(4) })).toEqual([]);
  expect(findRepeated({ cameraSegments: turn(5) })).toEqual([[10, 92, 5]]);
});

test('되풀이한 장면은 하나짜리 장면과 이름이 다르다', () => {
  const events = [left(0, 2), left(10, 12), left(20, 22)];
  expect(
    findFlags(createFacts({ events })).map(({ key, repeats }) => [
      key,
      repeats?.length,
    ]),
  ).toEqual([['window-left:repeated:2026-12-26T09:00:00.000Z', 3]]);
});
