import { expect, test, vi } from 'vitest';
import {
  ATTACHMENT_TOKEN_LIMIT,
  createAttachmentTokenCounter,
} from './attachment-tokens.js';

test('첨부별 토큰을 합산하고 다음 질문에는 사전만 재사용한다', () => {
  const tokenize = vi.fn((text: string) => text.split(' '));
  const load = vi.fn(() => ({ tokenize }));
  const count = createAttachmentTokenCounter(load);
  expect(count([])).toBe(0);
  expect(load).not.toHaveBeenCalled();
  expect(count([{ text: '야간 배차' }, { text: 'A,175,194' }])).toBe(3);
  expect(tokenize).toHaveBeenCalledWith('야간 배차', {
    add_special_tokens: false,
  });
  expect(count([{ text: '정정' }])).toBe(1);
  expect(load).toHaveBeenCalledTimes(1);
});

test('파일 내용을 자르지 않고 한도와 한도 초과를 구별한다', () => {
  const count = createAttachmentTokenCounter(() => ({
    tokenize: (text) => text.split(' '),
  }));
  const files = [
    { text: '대기 '.repeat(9999) + '승인' },
    { text: 'A '.repeat(9999) + 'B' },
  ];
  expect(count(files)).toBe(ATTACHMENT_TOKEN_LIMIT);
  expect(count([...files, { text: '한도초과' }])).toBe(20_001);
});

test('사전이 없어도 미첨부 질문은 허용하고 첨부 오류는 내부 경로 없이 전달한다', () => {
  const count = createAttachmentTokenCounter(() => {
    throw new Error('internal tokenizer path');
  });
  expect(() => count([{ text: '수량' }])).toThrow(
    /^ATTACHMENT_TOKENIZER_UNAVAILABLE$/,
  );
  expect(count([])).toBe(0);
});
