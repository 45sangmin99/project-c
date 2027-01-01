import { expect, test } from 'vitest';
import { jobStep } from '../../../../lib/hiring-plan';
import type { Context, Finding } from './agent-tools';
import {
  requestsPrivacy,
  withoutPrivacyRequest,
  anonymizeResults,
} from './agent-privacy';

test.each([
  '이름 가리고',
  '이름은 숨기고',
  '실명 없이',
  '개인 정보는 빼고',
  '익명으로',
  '비식별로',
  '연락처를 제외하고',
  '성명은 마스킹',
])('%s 요청을 명단 조건에서 분리한다', (prefix) => {
  const question = prefix + ' 직전 명단 다시 보여줘';
  expect(requestsPrivacy(question)).toBe(true);
  expect(withoutPrivacyRequest(question)).toBe('직전 명단 다시 보여줘');
});
const ctx = { people: [{ name: '강건혁' }] } as Context;
const raw = '강건혁 test@example.com 010.1234.5678 +82 10 1234 5678';
const result: Finding = {
  ids: ['1'],
  step: jobStep.parse({ action: 'move', who: raw, memo: raw }),
  details: [{ id: '1', label: raw }],
  summary: raw,
  text: raw,
  reply: raw,
  previewAction: true,
  boardSelection: true,
  mail: true,
  mailDraft: { subject: raw, body: raw },
  batchMemo: { personIds: ['1'], text: raw },
};
test.each([true, false])(
  '익명 응답은 원문과 조작을 차단한다 (원문 요청 %s)',
  (openApplication) => {
    const [safe] = anonymizeResults([{ ...result, openApplication }], ctx);
    expect(safe).toMatchObject({
      anonymous: true,
      openApplication: false,
      boardSelection: false,
      mail: false,
      previewAction: false,
      step: { action: 'none' },
      details: [],
      ids: openApplication ? [] : ['1'],
    });
    expect(JSON.stringify(safe)).not.toMatch(
      /강건혁|example|5678|mailDraft|batchMemo/,
    );
    expect(requestsPrivacy('그중 첫 번째를 합격시켜', [safe])).toBe(true);
    expect(requestsPrivacy('이번에는 실명으로 다시 보여줘', [safe])).toBe(
      false,
    );
  },
);
