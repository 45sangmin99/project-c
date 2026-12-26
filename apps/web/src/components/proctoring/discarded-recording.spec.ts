import type { ProctoringRecord } from '@project-c/contracts';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test, vi } from 'vitest';
import { DiscardedRecording } from './discarded-recording';
import { DiscardSummary } from './retention/complete-review';

// 이 테스트는 @/로 시작하는 주소를 읽지 못한다.
vi.mock('./flags/scene-timeline', () => ({ SceneTimeline: () => null }));
vi.mock('../ui/button', () => ({ Button: 'button' }));
vi.mock('../ui/dialog', () => ({ Dialog: 'dialog' }));
vi.mock('../ui/icon', () => ({ Icon: () => null }));
vi.mock('../ui/layout', () => ({ ActionRow: 'div' }));

const START = Date.parse('2026-12-26T09:00:00.000Z');
const at = (seconds: number) => new Date(START + seconds * 1000).toISOString();

const createFlag = (
  start: number,
  verdict: 'ok' | 'suspicious' | null,
): ProctoringRecord['flags'][number] => ({
  key: `window-left:${at(start)}`,
  type: 'window-left',
  channel: null,
  startedAt: at(start),
  endedAt: at(start + 5),
  verdict,
});

const record: ProctoringRecord = {
  id: 's1',
  startedAt: at(0),
  endedAt: at(120),
  expiresAt: '2027-03-26T09:00:00.000Z',
  files: {
    status: 'deleted',
    reason: 'reviewed',
    deletedAt: '2027-01-02T09:00:00.000Z',
  },
  isInProgress: false,
  earlierAttemptCount: 0,
  segments: [],
  gaps: [],
  flags: [
    createFlag(10, 'ok'),
    createFlag(30, 'suspicious'),
    createFlag(50, null),
  ],
  uncheckedFaces: [
    { startedAt: at(60), endedAt: at(70), status: 'discarded' },
    { startedAt: at(80), endedAt: at(90), status: 'failed' },
  ],
};

const render = (canJudge: boolean) =>
  renderToStaticMarkup(createElement(DiscardedRecording, { record, canJudge }));

test('폐기한 때와 이유, 장면의 시각과 판단을 보여 주고 재생하거나 판단할 수 없다', () => {
  const page = render(true);

  expect(page).toContain(
    '2027년 1월 2일에 폐기했습니다. 담당자가 검토를 완료했습니다.',
  );
  for (const time of ['0:10~0:15', '0:30~0:35', '0:50~0:55']) {
    expect(page).toContain(time);
  }
  expect(page).toContain('문제 없음');
  expect(page).toContain('의심됨');
  expect(page).toContain('하지 않음');
  expect(page).toContain('2개를 판단했습니다');
  expect(page).not.toContain('<button');
  expect(page).not.toContain('재생');

  expect(page).toContain('폐기해서 확인하지 못함');
  expect(page).not.toContain('직접 봐 주세요');
});

test('연습에서 본인이 볼 때는 판단을 적지 않는다', () => {
  const page = render(false);

  expect(page).toContain('0:10~0:15');
  expect(page).not.toContain('판단');
});

test('폐기하기 전에 판단하지 않은 장면의 수와, 지우는 것과 남는 것을 알린다', () => {
  const summarize = (flags: ProctoringRecord['flags']) =>
    renderToStaticMarkup(
      createElement(DiscardSummary, { record: { ...record, flags } }),
    );

  const page = summarize(record.flags);
  expect(page).toContain('판단하지 않은 장면이 1개 있습니다');
  expect(page).toContain('바로 지우는 것');
  expect(page).toContain('2027년 3월 26일까지 남는 것');
  expect(summarize([createFlag(10, 'ok')])).not.toContain('판단하지 않은');
});

test('방금 끝난 응시에 빈 구간이 있으면 늦게 오는 영상을 잃을 수 있다고 알린다', () => {
  vi.useFakeTimers({ now: START + 180_000 });
  const files = { status: 'kept', expiresAt: record.expiresAt } as const;
  const gap = { channel: 'phone', startedAt: at(0), endedAt: at(20) } as const;
  const summarize = (gaps: ProctoringRecord['gaps']) =>
    renderToStaticMarkup(
      createElement(DiscardSummary, { record: { ...record, files, gaps } }),
    );

  expect(summarize([gap])).toContain('아직 올라오는 영상이 있을 수 있습니다');
  expect(summarize([])).not.toContain('아직 올라오는 영상');
  vi.setSystemTime(START + 24 * 60 * 60_000);
  expect(summarize([gap])).not.toContain('아직 올라오는 영상');
  vi.useRealTimers();
});

test('끝내지 않고 나간 응시와, 함께 폐기할 앞선 응시를 알린다', () => {
  const summarize = (changes: Partial<ProctoringRecord>) =>
    renderToStaticMarkup(
      createElement(DiscardSummary, { record: { ...record, ...changes } }),
    );

  const plain = summarize({});
  expect(plain).not.toContain('나간 것으로 보입니다');
  expect(plain).not.toContain('먼저 시작한 응시');
  expect(summarize({ endedAt: null })).toContain(
    '응시를 끝내지 않고 나간 것으로 보입니다',
  );
  expect(summarize({ earlierAttemptCount: 2 })).toContain(
    '먼저 시작한 응시 2개의 영상과 사진도',
  );
});

test('얼굴을 아직 세지 않은 구간의 수와, 그 장면을 찾지 못하는 것을 알린다', () => {
  const summarize = (status: 'waiting' | 'delayed' | 'failed') =>
    renderToStaticMarkup(
      createElement(DiscardSummary, {
        record: {
          ...record,
          uncheckedFaces: [
            { startedAt: at(0), endedAt: at(10), status },
            { startedAt: at(40), endedAt: at(50), status },
          ],
        },
      }),
    );

  expect(summarize('waiting')).toContain('확인하지 못한 구간이 2개 있습니다');
  expect(summarize('delayed')).toContain('확인하지 못한 구간이 2개 있습니다');
  // 세다가 그만둔 구간은 기다려도 찾지 못한다.
  expect(summarize('failed')).not.toContain('확인하지 못한 구간이');
});
