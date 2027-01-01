import { expect, test } from 'vitest';
import {
  createPlayback,
  findNearbySegments,
  findLatestPosition,
  findVisiblePosition,
  formatPosition,
  mergeSegments,
} from './playback';

const segments = [
  { id: 'a', startMs: 100, endMs: 10_100 },
  { id: 'b', startMs: 10_000, endMs: 20_000 },
  { id: 'c', startMs: 30_000, endMs: 40_000 },
];

test('지금 재생할 조각과 미리 받을 조각을 찾는다', () => {
  const find = (positionMs: number) => {
    const { current, next } = findNearbySegments(segments, positionMs);
    return [current?.id, next?.id];
  };

  expect(find(0)).toEqual([undefined, 'a']);
  expect(find(5000)).toEqual(['a', 'b']);
  // 겹친 구간에서는 뒤의 조각을 쓴다.
  expect(find(10_050)).toEqual(['b', 'c']);
  expect(find(25_000)).toEqual([undefined, 'c']);
  expect(find(35_000)).toEqual(['c', undefined]);
  expect(find(40_000)).toEqual([undefined, undefined]);
  expect(findNearbySegments([], 0)).toEqual({
    current: undefined,
    next: undefined,
  });
});

test('짧은 조각이 끝나면 아직 이어지는 앞의 조각을 다시 쓴다', () => {
  // 서버의 findRecordingGaps도 같은 조각에서 빈 구간을 찾지 않는다.
  const overlapped = [
    { id: 'a', startMs: 10_000, endMs: 20_000 },
    { id: 'b', startMs: 14_000, endMs: 15_000 },
  ];
  const find = (positionMs: number) =>
    findNearbySegments(overlapped, positionMs).current?.id;

  expect(find(12_000)).toBe('a');
  expect(find(14_500)).toBe('b');
  expect(find(16_000)).toBe('a');
  expect(find(20_000)).toBeUndefined();
});

test('기록의 시각을 녹화 시작부터 잰 시간으로 바꾼다', () => {
  const playback = createPlayback({
    id: '019b5a00-0000-7000-8000-000000000000',
    startedAt: '2026-12-26T09:00:00.000Z',
    endedAt: null,
    expiresAt: '2027-03-26T09:00:00.000Z',
    files: { status: 'kept', expiresAt: '2027-01-09T09:00:00.000Z' },
    isInProgress: false,
    earlierAttemptCount: 0,
    segments: [
      {
        id: '3f0c8f5e-1c56-4c5b-9a43-1f0f6f3b2a10',
        channel: 'camera',
        startedAt: '2026-12-26T09:00:05.000Z',
        durationMs: 10_000,
      },
    ],
    gaps: [
      {
        channel: 'camera',
        startedAt: '2026-12-26T09:00:00.000Z',
        endedAt: '2026-12-26T09:00:05.000Z',
      },
    ],
    flags: [
      {
        key: 'window-left:2026-12-26T09:00:20.000Z',
        type: 'window-left',
        channel: null,
        startedAt: '2026-12-26T09:00:12.000Z',
        endedAt: '2026-12-26T09:00:20.000Z',
        repeats: null,
        verdict: 'ok',
      },
    ],
    uncheckedFaces: [
      {
        startedAt: '2026-12-26T09:00:05.000Z',
        endedAt: '2026-12-26T09:00:15.000Z',
      },
    ],
    comparedFaceCount: 0,
  });

  expect(playback.durationMs).toBe(15_000);
  expect(playback.segments.camera[0]).toMatchObject({
    startMs: 5000,
    endMs: 15_000,
  });
  expect(playback.gaps).toEqual([
    { channel: 'camera', startMs: 0, endMs: 5000 },
  ]);
  // 마지막 영상보다 늦게 끝난 장면은 재생할 수 있는 데까지만 보여 준다.
  expect(playback.scenes).toMatchObject([
    { type: 'window-left', verdict: 'ok', startMs: 12_000, endMs: 15_000 },
  ]);
  expect(playback.uncheckedFaces).toEqual([{ startMs: 5000, endMs: 15_000 }]);
});

test('보여 줄 영상이 없으면 함께 나오기 시작하는 때로 옮긴다', () => {
  const start = (id: string, startMs: number) => [
    { id, startMs, endMs: startMs + 10_000 },
  ];
  const find = (positionMs: number, phoneStartMs: number) =>
    findVisiblePosition(
      {
        segments: {
          screen: start('screen', 300),
          camera: start('camera', 900),
          phone: start('phone', phoneStartMs),
        },
      },
      positionMs,
    );

  expect(find(0, 2500)).toBe(2500);
  // 한참 뒤에 연결한 휴대폰은 기다리지 않는다.
  expect(find(0, 60_000)).toBe(900);
  expect(find(5000, 2500)).toBe(5000);
  // 뒤에도 영상이 없으면 그대로 둔다.
  expect(find(90_000, 2500)).toBe(90_000);
});

test('위치를 시계처럼 적는다', () => {
  expect(formatPosition(83_400)).toBe('1:23');
  expect(formatPosition(3_723_000)).toBe('1:02:03');
});

test('응시 중인 기록은 모든 영상이 올라온 곳까지 따라가고, 끊긴 영상은 기다리지 않는다', () => {
  const end = (endMs: number) => [{ id: String(endMs), startMs: 0, endMs }];
  const find = (screen: number, camera: number, phone: number) =>
    findLatestPosition({
      segments: {
        screen: end(screen),
        camera: end(camera),
        phone: phone === 0 ? [] : end(phone),
      },
    });

  expect(find(60_000, 58_000, 52_000)).toBe(52_000);
  expect(find(60_000, 58_000, 10_000)).toBe(58_000);
  expect(find(60_000, 58_000, 0)).toBe(58_000);
  expect(
    findLatestPosition({ segments: { screen: [], camera: [], phone: [] } }),
  ).toBe(0);
});

test('담아 둔 영상이 있는 구간은 그것으로 보고, 나머지는 녹화 영상으로 잇는다', () => {
  const piece = (id: string, startMs: number, endMs: number) => ({
    id,
    startMs,
    endMs,
  });
  const merged = mergeSegments(
    [
      piece('녹화1', 0, 10_000),
      piece('녹화2', 10_000, 20_000),
      piece('녹화3', 20_000, 24_000),
      piece('녹화4', 24_000, 34_000),
    ],
    [piece('담음1', 14_000, 19_000), piece('담음2', 18_990, 25_000)],
  );
  const find = (positionMs: number) =>
    findNearbySegments(merged, positionMs).current?.id;

  expect(find(12_000)).toBe('녹화2');
  expect(find(15_000)).toBe('담음1');
  expect(find(22_000)).toBe('담음2');
  expect(find(30_000)).toBe('녹화4');
  expect(merged.map(({ id }) => id)).not.toContain('녹화3');
});
