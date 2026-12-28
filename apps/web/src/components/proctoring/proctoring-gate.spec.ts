import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, test, vi } from 'vitest';
import { ProctoringGate } from './proctoring-gate';
import { useProctoring } from './proctoring-session';

vi.mock('../ui/button', () => ({
  Button: 'button',
  ButtonLink: ({ href, children }: { href: string; children: string }) =>
    createElement('a', { href }, children),
}));
vi.mock('./camera-preview', () => ({ CameraPreview: 'video' }));
vi.mock('./cover-clock', () => ({ CoverClock: 'time' }));
vi.mock('./connect-button', () => ({ ConnectButton: 'button' }));
vi.mock('./fullscreen-button', () => ({ FullscreenButton: 'button' }));
vi.mock('./flags/notice-bar', () => ({ NoticeBar: 'section' }));
vi.mock('./phone-alert', () => ({ PhoneAlert: 'section' }));
vi.mock('./proctoring-session', () => ({
  finishProctoring: vi.fn(),
  useProctoring: vi.fn(),
}));

const PREPARE_HREF = '/problems/1003/prepare?invite=1-c';

afterEach(() => {
  vi.resetAllMocks();
});

function openExam(
  active: { mode: 'exam' | 'practice'; problemId: string } | null,
  {
    hasExtraMonitor = false,
    isFullscreen = true,
    isFaceAway = false,
    isRequired = true,
  } = {},
): string {
  const proctoring = {
    active,
    isLoaded: true,
    streams: { screen: {}, camera: {} },
    hasExtraMonitor,
    isFullscreen,
    isFaceAway,
    phone: 'active',
  };
  vi.mocked(useProctoring).mockReturnValue(
    proctoring as unknown as ReturnType<typeof useProctoring>,
  );
  return renderToStaticMarkup(
    createElement(ProctoringGate, {
      requiredExam: isRequired
        ? { problemId: '1003', prepareHref: PREPARE_HREF }
        : undefined,
      children: '시험 문제',
    }),
  );
}

test('이 문제의 시험 감독을 시작해야 문제를 보여 준다', () => {
  expect(openExam({ mode: 'exam', problemId: '1003' })).toContain('시험 문제');
});

test.each([
  ['감독이 없으면', null],
  // 연습은 얼굴 사진과 신분증 없이도 시작할 수 있다.
  ['연습 감독이면', { mode: 'practice', problemId: '1003' }],
  ['다른 문제의 감독이면', { mode: 'exam', problemId: '1005' }],
] as const)('%s 문제를 가리고 준비 화면으로 보낸다', (_, active) => {
  const page = openExam(active);

  expect(page).not.toContain('시험 문제');
  expect(page).toContain(`href="${PREPARE_HREF}"`);
});

test.each([
  ['모니터를 더 연결하면', '모니터가 두 대 이상', { hasExtraMonitor: true }],
  ['전체 화면을 풀면', '전체 화면이 아닙니다', { isFullscreen: false }],
  ['얼굴이 사라지면', '얼굴이 보이지 않습니다', { isFaceAway: true }],
])(
  '기업 시험에서 %s 되돌릴 때까지 가리고, 연습에서는 가리지 않는다',
  (_, title, change) => {
    const exam = { mode: 'exam', problemId: '1003' } as const;
    const covered = openExam(exam, change);

    expect(covered).toContain(title);
    expect(covered).toContain('<time>');
    // 남은 시간이 이어서 흐르도록 풀이 화면은 지우지 않는다.
    expect(covered).toContain('시험 문제');
    expect(covered).toContain('inert');
    expect(openExam(exam)).not.toContain(title);
    const practice = openExam(
      { mode: 'practice', problemId: '1003' },
      { ...change, isRequired: false },
    );
    expect(practice).not.toContain(title);
  },
);
