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
  faceCounts: readonly number[] | null,
  { duration = 10, failures = 0, uploaded = 690 } = {},
): CameraSegment => ({
  startedAt: at(start),
  durationMs: Math.round(duration * 1000),
  uploadedAt: at(uploaded),
  faceCounts,
  analysisFailures: failures,
});

const repeat = (count: number, length: number): number[] =>
  Array.from({ length }, () => count);

function findUnchecked(
  cameraSegments: readonly CameraSegment[],
  areFilesClosed = false,
) {
  const facts = createFacts({});
  const period = getPeriod(facts);
  return findUncheckedFaces(
    cameraSegments,
    createFaceSpans(cameraSegments, period),
    { ...period, now: facts.now, areFilesClosed },
  ).map(({ startedAt, endedAt, status }) => [
    (Date.parse(startedAt) - START) / 1000,
    (Date.parse(endedAt) - START) / 1000,
    status,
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

test('10초 넘게 얼굴이 없어야 장면이 된다', () => {
  const absent = (seconds: number) =>
    find({
      cameraSegments: [
        segment(0, [...repeat(1, 5), ...repeat(0, seconds), 1], {
          duration: 6 + seconds,
        }),
      ],
    });
  expect(absent(9)).toEqual([]);
  expect(absent(10)).toEqual([]);
  expect(absent(11)).toEqual([['no-face', 5, 16]]);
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

  // 두 조각이 6초 겹친다. 따로 세면 7초와 8초를 더해 15초지만 실제로는 9초다.
  const overlapped = [
    segment(0, [...repeat(1, 3), ...repeat(0, 7)]),
    segment(4, [...repeat(0, 8), 1, 1]),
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
  // 앞뒤로 6초씩 없었고 그 사이 30초는 영상이 없다.
  const cameraSegments = [
    segment(0, [...repeat(1, 4), ...repeat(0, 6)]),
    segment(40, [...repeat(0, 6), ...repeat(1, 4)]),
  ];
  expect(find({ cameraSegments })).toEqual([]);
  // 조각 사이의 짧은 틈은 이어서 보지만 그 시간은 빼고 센다.
  const withShortGap = (absentAfter: number) => [
    segment(0, [...repeat(1, 4), ...repeat(0, 6)]),
    segment(11.5, [...repeat(0, absentAfter), 1]),
  ];
  expect(find({ cameraSegments: withShortGap(4) })).toEqual([]);
  expect(find({ cameraSegments: withShortGap(5) })).toEqual([
    ['no-face', 4, 16.5],
  ]);
});

test('시험 밖의 시간은 세지 않는다', () => {
  const cameraSegments = [segment(-5, repeat(0, 14), { duration: 14 })];
  expect(find({ cameraSegments })).toEqual([]);
  expect(
    find({ endedAt: at(10), cameraSegments: [segment(0, repeat(0, 10))] }),
  ).toEqual([]);
});

test('분석하지 못한 조각은 얼굴 없음이 아니라 확인하지 못한 구간이다', () => {
  const cameraSegments = [
    segment(0, repeat(1, 10)),
    segment(10, null, { failures: 3 }),
    segment(20, null, { failures: 3 }),
    segment(30, null, { failures: 1 }),
    segment(40, repeat(0, 9)),
  ];
  expect(find({ cameraSegments })).toEqual([]);
  expect(findUnchecked(cameraSegments)).toEqual([
    [10, 30, 'failed'],
    [30, 40, 'waiting'],
  ]);
});

test('올라온 지 2분이 넘도록 세지 못했으면 차례를 기다리는 것과 구별한다', () => {
  // 지금은 700초다.
  expect(
    findUnchecked([
      segment(0, null, { uploaded: 579 }),
      segment(10, null, { uploaded: 580 }),
      segment(20, null, { uploaded: 580, failures: 3 }),
    ]),
  ).toEqual([
    [0, 10, 'delayed'],
    [10, 20, 'waiting'],
    [20, 30, 'failed'],
  ]);
});

test('조각의 뒷부분만 세지 못했거나 다른 조각과 겹치면 모르는 구간만 알린다', () => {
  expect(findUnchecked([segment(0, repeat(1, 4))])).toEqual([
    [4, 10, 'failed'],
  ]);
  expect(findUnchecked([segment(0, null), segment(4, repeat(1, 10))])).toEqual([
    [0, 4, 'waiting'],
  ]);
  // 조각 끝의 1초도 안 되는 시간은 알리지 않는다.
  expect(
    findUnchecked([segment(0, repeat(1, 10), { duration: 10.4 })]),
  ).toEqual([]);
});

test('저장한 값이 같아도 기준을 바꾸면 장면이 달라진다', () => {
  const facts = {
    events: [left(10, 15)],
    cameraSegments: [segment(0, repeat(0, 8), { duration: 8 })],
  };
  expect(find(facts)).toEqual([['window-left', 10, 15]]);
  expect(
    find(facts, { ...DEFAULT_THRESHOLDS, windowLeftMs: 6000, noFaceMs: 5000 }),
  ).toEqual([['no-face', 0, 8]]);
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

test('영상을 폐기했으면 세지 못한 조각을 실패와 구별하고, 다 센 조각은 그대로 둔다', () => {
  const segments = [
    segment(0, repeat(1, 10)),
    segment(10, null, { uploaded: 699 }),
    segment(20, null, { uploaded: 30 }),
    segment(30, null, { failures: 3 }),
  ];
  expect(findUnchecked(segments, true)).toEqual([
    [10, 30, 'discarded'],
    [30, 40, 'failed'],
  ]);
});
