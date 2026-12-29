import type { RecordingChannel, Stills } from '@project-c/contracts';
import { expect, test } from 'vitest';
import { chooseStills, getStillTime } from './choose-stills';

const createStills = (
  channels: readonly RecordingChannel[],
  facePhotoId: string | null = 'face',
): Stills => ({
  sessionId: 'session',
  facePhotoId,
  segments: channels.map((channel) => ({ id: channel, channel, offsetMs: 0 })),
});
const ALL = ['camera', 'phone', 'screen'] as const;

test.each([
  ['different-face', ALL, ['face', 'camera']],
  ['multiple-faces', ALL, ['camera']],
  ['window-left', ALL, ['screen']],
  ['monitor-added', ALL, ['phone']],
  ['monitor-added', ['camera', 'screen'], ['screen']],
  ['head-turned', ALL, ['camera', 'phone']],
  ['head-turned', ['camera'], ['camera']],
  ['no-face', ALL, ['phone']],
  ['no-face', ['camera'], ['camera']],
  ['recording-gap', ['camera', 'phone'], ['camera']],
] as const)('%s 장면에 %s 영상이 있으면 %s', (type, channels, ids) => {
  expect(
    chooseStills(type, createStills(channels)).map(({ id }) => id),
  ).toEqual(ids);
});

test('얼굴 사진이 없으면 웹캠만, 웹캠이 없으면 아무것도 보여 주지 않는다', () => {
  expect(chooseStills('different-face', createStills(ALL, null))).toHaveLength(
    1,
  );
  expect(chooseStills('different-face', createStills(['phone']))).toEqual([]);
});

test('짧은 장면은 가운데를, 긴 장면은 5초 뒤를 보여 준다', () => {
  const getSecond = (seconds: number) =>
    Date.parse(
      getStillTime({
        key: 'a',
        startedAt: new Date(0).toISOString(),
        endedAt: new Date(seconds * 1000).toISOString(),
      }),
    ) / 1000;
  expect(getSecond(4)).toBe(2);
  expect(getSecond(10)).toBe(5);
  expect(getSecond(600)).toBe(5);
  expect(getSecond(0)).toBe(0);
});
