import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test, vi } from 'vitest';
import type { WorkspaceStatus } from '@project-c/contracts';
import { PracticeEntry } from '../practice/practice-entry';
import { CodexStart } from './codex-start';

test('무신사 실습에만 별도 Codex 시작 링크를 둔다', () => {
  const entry = (problemId: string, workspace = true) =>
    renderToStaticMarkup(
      createElement(PracticeEntry, {
        visitor: true,
        problemId,
        workspace,
        canProctor: false,
        versionId: 'v1',
      }),
    );
  expect(entry('musinsa')).toContain(
    '/problems/musinsa/solve?workspace=1&amp;version=v1&amp;codex=1',
  );
  expect(entry('musinsa')).toContain('Codex로 시작');
  expect(entry('musinsa', false)).not.toContain('Codex로 시작');
  expect(entry('musinsa-size')).not.toContain('Codex로 시작');
});
test('준비 중에는 공개 설명과 입력을 제공하고 실행 준비 전에는 시작할 수 없다', () => {
  const screen = (ready: boolean) =>
    renderToStaticMarkup(
      createElement(CodexStart, {
        problem: {
          title: '대학교 수강신청 시스템',
          request: '공개 요구사항',
          client: '무신사',
        },
        attempt: {
          attemptId: 'a',
          state: ready ? 'READY' : 'PREPARING',
          loginReady: ready,
        } as WorkspaceStatus,
        adopt: () => {},
        notice: '',
      }),
    );
  expect(screen(false)).toContain('gpt-6.2-sol');
  expect(screen(false)).toContain('공개 요구사항');
  expect(screen(false)).toContain('Codex에게 질문하기');
  expect(screen(false)).not.toContain('코딩 시작');
  expect(screen(true)).toContain('코딩 시작');
});
vi.mock('@/lib/class-names', () => import('../../../lib/class-names'));
