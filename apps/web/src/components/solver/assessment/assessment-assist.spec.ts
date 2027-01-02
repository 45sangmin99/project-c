import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, test, vi } from 'vitest';
import { AssessmentAssist } from './assessment-assist';
import type { AssessmentSheet } from './assessment-sheet';
import * as assistant from './use-browser-assistant';

const problem: AssessmentSheet = {
  id: 'test',
  assessment: 'application',
  title: '자료 대조',
  background: '',
  minutes: 30,
  rules: [],
  questions: [{ prompt: '어떤 자료가 필요한가요?', choices: [] }],
  submission: '',
  materials: '',
  files: [
    { path: 'brief.pdf', body: '' },
    { path: 'evidence.png', body: '' },
  ],
};

function panel(attachmentTokens?: Record<string, number>) {
  if (attachmentTokens) {
    vi.spyOn(assistant, 'useBrowserAssistant').mockReturnValue({
      limits: {
        limit: 10,
        remaining: 8,
        pending: false,
        cooldownMs: 4200,
        attachmentLimit: 20000,
        attachmentTokens,
      },
      checking: false,
      seconds: 5,
      failure: '',
      accept: vi.fn(),
      reload: vi.fn(),
    });
  }
  return renderToStaticMarkup(
    createElement(AssessmentAssist, {
      problem,
      index: 0,
      attached: problem.files.map((file) => file.path),
      setAttached: vi.fn(),
      onClose: vi.fn(),
      attemptId: attachmentTokens ? 'test' : undefined,
    }),
  );
}

afterEach(() => {
  vi.restoreAllMocks();
});

test('이번 질문에 선택한 파일 합계가 한도와 같으면 경고하지 않는다', () => {
  const html = panel({
    'brief.pdf': 12000,
    'evidence.png': 8000,
    'events.txt': 1,
  });
  expect(html).toContain('8/10회 남음');
  expect(html).toContain('다음 질문까지 5초');
  expect(html).toContain('20,000 / 20,000 토큰');
  expect(html).not.toContain('role="alert"');
  expect(html).not.toMatch(/<textarea[^>]*readonly/i);
});

test('한도를 넘거나 파일을 읽지 못하면 원인을 알려 준다', () => {
  expect(panel({ 'brief.pdf': 12000, 'evidence.png': 8001 })).toContain(
    '첨부 한도를 넘었어요',
  );
  expect(panel({ 'brief.pdf': 12000 })).toContain(
    'evidence.png 자료를 읽을 수 없어요',
  );
});

test('미리보기는 예시임을 표시하고 실제 토큰 수나 남은 횟수를 추정하지 않는다', () => {
  const html = panel();
  expect(html).toContain('예시 응답');
  expect(html).not.toContain('회 남음');
  expect(html).not.toContain('/ 20,000 토큰');
});
