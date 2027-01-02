import { expect, test } from 'vitest';
import { verdictLabel, verdicts } from './verdicts';

test('일반 진행과 근거 부족을 긍정 평가로 표시하지 않는다', () => {
  expect(verdictLabel('✓', 'approved')).toBe('진행 승인');
  expect(verdictLabel('✓', 'progressed')).toBe('일반 진행');
  expect(verdictLabel('—', 'unclear')).toBe('근거 부족');
  expect(verdicts.map((v) => v.mark)).not.toContain('—');
  expect(verdictLabel('?!', 'repeated')).toBe('불필요한 반복');
  expect(verdictLabel('?!', 'skipped')).toBe('놓친 선택');
  expect(verdictLabel('!', 'corrected')).toBe('방향 수정');
});
