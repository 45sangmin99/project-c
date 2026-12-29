import type { Assessment } from '@project-c/contracts';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test, vi } from 'vitest';
import { blankAssessment } from '../assessment/examples';
import { AssessmentBuilder } from './assessment-builder';
import { suggestAssessment } from './local-planner';

// 이 테스트는 @/로 시작하는 주소를 읽지 못한다.
vi.mock('../../ui/button', () => ({ Button: 'button', TextButton: 'button' }));
vi.mock('../../ui/icon', () => ({ Icon: () => null }));
vi.mock('../../ui/layout', () => ({ Note: 'p' }));
vi.mock('../../ui/fields', () => ({
  Field: 'div',
  Select: 'select',
  TextArea: 'textarea',
  TextInput: 'input',
}));
vi.mock('./problem-review', () => ({ ProblemReview: () => null }));
vi.mock('./proposal-options', () => ({ ProposalOptions: () => null }));
vi.mock('./profile-comparison', () => ({ ProfileComparison: () => null }));

const draft: Assessment = {
  ...suggestAssessment({
    ...blankAssessment('plan', new Date('2026-12-29T00:00:00Z')),
    jobRole: '마케터',
    idealCandidate: '정확한 사람',
  }),
  step: 4,
};

function isRecordingChecked(
  initial: Assessment,
  { online = true, canProctor = true } = {},
): boolean {
  const html = renderToStaticMarkup(
    createElement(AssessmentBuilder, {
      initial,
      online,
      canProctor,
      busy: false,
      onSave: () => {},
    }),
  );
  const box = html.match(/<input type="checkbox"[^>]*>/)?.[0];
  if (!box) {
    throw new Error('시험 감독을 고르는 칸이 없습니다');
  }
  return box.includes('checked');
}

test('녹화할 수 있는 서버에서 만드는 기업 평가는 시험 감독을 켠 채로 시작한다', () => {
  expect(isRecordingChecked(draft)).toBe(true);
});

test('담당자가 끈 시험 감독은 초안을 다시 열어도 꺼져 있다', () => {
  expect(isRecordingChecked({ ...draft, isProctored: false })).toBe(false);
});

test('모의 평가나 감독을 쓸 수 없는 서버에서는 꺼 둔다', () => {
  expect(isRecordingChecked(draft, { online: false })).toBe(false);
  expect(isRecordingChecked(draft, { canProctor: false })).toBe(false);
});
