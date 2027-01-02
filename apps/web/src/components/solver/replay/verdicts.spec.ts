import { expect, test } from 'vitest';
import { essayLabel, verdictLabel, verdicts } from './verdicts';

test('일반 진행과 근거 부족을 긍정 평가로 표시하지 않는다', () => {
  expect(verdictLabel('✓', 'approved')).toBe('진행 승인');
  expect(verdictLabel('✓', 'progressed')).toBe('일반 진행');
  expect(verdictLabel('✓', 'unclear')).toBe('맥락 미확인');
  expect(verdicts.map((v) => v.mark)).not.toContain('—');
  expect(verdictLabel('?!', 'repeated')).toBe('불필요한 반복');
  expect(verdictLabel('?!', 'skipped')).toBe('놓친 선택');
  expect(verdictLabel('!', 'corrected')).toBe('방향 수정');
});
test('가설과 실수를 구분하고 서술형에는 별도 설명을 붙인다', () => {
  expect(verdictLabel('!?')).toBe('흥미로운 판단');
  expect(verdictLabel('?!')).toBe('아쉬운 판단');
  expect(essayLabel('!?')).toBe('검증이 남은 가설');
  expect(essayLabel('?!')).toBe('핵심 설명 누락');
  expect(essayLabel('??')).toBe('실제 동작과 모순');
  expect(new Set(verdicts.map((v) => essayLabel(v.mark))).size).toBe(6);
});
