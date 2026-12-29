import type { FlagVerdict, RecordingChannel } from '@project-c/contracts';
import { expect, test } from 'vitest';
import type { UnjudgedFlag } from './find-flags.js';
import {
  addVerdicts,
  createVerdictKey,
  replaceVerdict,
  type StoredVerdict,
} from './match-verdicts.js';

const START = Date.parse('2026-12-26T09:00:00.000Z');
const at = (seconds: number) => new Date(START + seconds * 1000).toISOString();

function createFlag(
  type: UnjudgedFlag['type'],
  start: number,
  end: number,
  channel: RecordingChannel | null = null,
): UnjudgedFlag {
  const key = [type, channel, at(start)].filter(Boolean).join(':');
  return {
    key,
    type,
    channel,
    startedAt: at(start),
    endedAt: at(end),
    repeats: null,
  };
}

const judge = (flag: UnjudgedFlag, verdict: FlagVerdict): StoredVerdict => ({
  flagKey: createVerdictKey(flag),
  verdict,
});
/** 끝을 적지 않던 때에 저장한 판단 */
const judgeBefore = (
  { key }: UnjudgedFlag,
  verdict: FlagVerdict,
): StoredVerdict => ({ flagKey: key, verdict });
const readVerdicts = (
  flags: readonly UnjudgedFlag[],
  stored: readonly StoredVerdict[],
) => addVerdicts(flags, stored).map(({ verdict }) => verdict);

test('늦게 온 영상으로 장면이 앞으로 길어져도 판단을 이어받는다', () => {
  const stored = [judge(createFlag('no-face', 26, 40), 'suspicious')];
  const [flag] = addVerdicts([createFlag('no-face', 20, 40)], stored);
  expect(flag.verdict).toBe('suspicious');
});

test('합쳐진 장면의 판단이 다르면 의심됨을, 같으면 그 판단을 남긴다', () => {
  const merged = [createFlag('no-face', 10, 60)];
  const first = createFlag('no-face', 10, 25);
  const second = createFlag('no-face', 40, 60);
  const resolve = (left: FlagVerdict, right: FlagVerdict) =>
    addVerdicts(merged, [judge(first, left), judge(second, right)])[0].verdict;

  expect(resolve('ok', 'suspicious')).toBe('suspicious');
  expect(resolve('suspicious', 'ok')).toBe('suspicious');
  expect(resolve('ok', 'ok')).toBe('ok');
});

test('종류나 영상이 다르거나 시각이 겹치지 않으면 이어받지 않는다', () => {
  const stored = [
    judge(createFlag('multiple-faces', 20, 30), 'ok'),
    judge(createFlag('no-face', 10, 20), 'ok'),
    judge(createFlag('no-face', 40, 60), 'ok'),
    judge(createFlag('recording-gap', 20, 30, 'phone'), 'ok'),
  ];
  const flags = [
    createFlag('no-face', 20, 40),
    createFlag('recording-gap', 20, 30, 'screen'),
  ];
  expect(addVerdicts(flags, stored).map(({ verdict }) => verdict)).toEqual([
    null,
    null,
  ]);
});

test('이탈끼리 겹쳐도 다른 이탈의 판단을 가져가지 않는다', () => {
  const notReturned = createFlag('window-left', 10, 600);
  const other = createFlag('window-left', 20, 25);
  const verdicts = addVerdicts(
    [notReturned, other],
    [judge(other, 'suspicious')],
  ).map(({ verdict }) => verdict);
  expect(verdicts).toEqual([null, 'suspicious']);
});

test('끊긴 구간의 앞부분 영상이 늦게 와서 시작이 뒤로 밀려도 판단을 이어받는다', () => {
  const stored = [judge(createFlag('recording-gap', 10, 60, 'camera'), 'ok')];
  const shortened = createFlag('recording-gap', 30, 60, 'camera');
  expect(readVerdicts([shortened], stored)).toEqual(['ok']);
});

test('나뉜 장면에는 모두 붙고, 겹치지 않는 장면으로는 옮겨 가지 않는다', () => {
  const stored = [judge(createFlag('recording-gap', 20, 60, 'phone'), 'ok')];
  const flags = [
    createFlag('recording-gap', 0, 20, 'phone'),
    createFlag('recording-gap', 20, 30, 'phone'),
    createFlag('recording-gap', 50, 60, 'phone'),
    createFlag('recording-gap', 60, 90, 'phone'),
    createFlag('recording-gap', 25, 55, 'screen'),
  ];
  expect(readVerdicts(flags, stored)).toEqual([null, 'ok', 'ok', null, null]);
});

test('시작만 적은 옛 판단도 읽는다', () => {
  const left = createFlag('window-left', 10, 20);
  const gap = createFlag('recording-gap', 40, 60, 'camera');
  const stored = [judgeBefore(left, 'ok'), judgeBefore(gap, 'suspicious')];

  expect(readVerdicts([left, gap], stored)).toEqual(['ok', 'suspicious']);
  // 앞으로 길어지면 이어받고, 시작이 뒤로 밀리면 끝을 몰라 이어받지 못한다.
  const longer = createFlag('recording-gap', 30, 60, 'camera');
  const shorter = createFlag('recording-gap', 50, 60, 'camera');
  expect(readVerdicts([longer, shorter], stored)).toEqual(['suspicious', null]);
});

test('나뉜 장면 하나를 다시 판단해도 다른 장면의 판단은 남는다', () => {
  const stored = [judge(createFlag('no-face', 10, 60), 'ok')];
  const first = createFlag('no-face', 10, 25);
  const second = createFlag('no-face', 40, 60);
  const other = createFlag('no-face', 80, 95);

  const { removedKeys, saved } = replaceVerdict(
    second,
    'suspicious',
    [first, second, other],
    stored,
  );

  expect(removedKeys).toEqual([stored[0].flagKey]);
  expect(readVerdicts([first, second, other], saved)).toEqual([
    'ok',
    'suspicious',
    null,
  ]);
});

test('하나에 한 판단과 되풀이한 장면의 판단이 서로 이어지지 않는다', () => {
  const time = (seconds: number) =>
    new Date(
      Date.parse('2026-12-26T09:00:00.000Z') + seconds * 1000,
    ).toISOString();
  const single: UnjudgedFlag = {
    key: `window-left:${time(0)}`,
    type: 'window-left',
    channel: null,
    startedAt: time(0),
    endedAt: time(10),
    repeats: null,
  };
  const repeated: UnjudgedFlag = {
    ...single,
    key: `window-left:repeated:${time(0)}`,
    endedAt: time(200),
    repeats: [{ startedAt: time(0), endedAt: time(2) }],
  };
  const verdictsAfter = (judged: UnjudgedFlag) =>
    addVerdicts(
      [single, repeated],
      [{ flagKey: createVerdictKey(judged), verdict: 'ok' }],
    ).map(({ verdict }) => verdict);
  expect(verdictsAfter(single)).toEqual(['ok', null]);
  expect(verdictsAfter(repeated)).toEqual([null, 'ok']);

  // 판단한 뒤에 한 번 더 되풀이해 길어져도 판단이 이어진다.
  const longer = { ...repeated, endedAt: time(280) };
  expect(
    addVerdicts(
      [longer],
      [{ flagKey: createVerdictKey(repeated), verdict: 'suspicious' }],
    )[0].verdict,
  ).toBe('suspicious');
});
