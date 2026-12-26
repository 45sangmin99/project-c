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
vi.mock('./connect-button', () => ({ ConnectButton: 'button' }));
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
): string {
  const proctoring = {
    active,
    isLoaded: true,
    streams: { screen: {}, camera: {} },
    phone: 'active',
  };
  vi.mocked(useProctoring).mockReturnValue(
    proctoring as unknown as ReturnType<typeof useProctoring>,
  );
  return renderToStaticMarkup(
    createElement(ProctoringGate, {
      requiredExam: { problemId: '1003', prepareHref: PREPARE_HREF },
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
