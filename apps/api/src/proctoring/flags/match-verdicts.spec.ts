import type { FlagVerdict, RecordingChannel } from '@project-c/contracts';
import { expect, test } from 'vitest';
import type { UnjudgedFlag } from './find-flags.js';
import { addVerdicts } from './match-verdicts.js';

const START = Date.parse('2026-12-26T09:00:00.000Z');
const at = (seconds: number) => new Date(START + seconds * 1000).toISOString();

function createFlag(
  type: UnjudgedFlag['type'],
  start: number,
  end: number,
  channel: RecordingChannel | null = null,
): UnjudgedFlag {
  const key = [type, channel, at(start)].filter(Boolean).join(':');
  return { key, type, channel, startedAt: at(start), endedAt: at(end) };
}

const judge = (
  { key }: UnjudgedFlag,
  verdict: FlagVerdict,
): { flagKey: string; verdict: FlagVerdict } => ({ flagKey: key, verdict });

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
