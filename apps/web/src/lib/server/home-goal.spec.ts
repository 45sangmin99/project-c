import { afterEach, expect, it, vi } from 'vitest';
import { findGoal } from './home-goal';

function mockTool(name: string, input: unknown) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      Response.json({
        choices: [
          {
            finish_reason: 'tool_calls',
            message: {
              tool_calls: [
                {
                  id: 'call-1',
                  type: 'function',
                  function: { name, arguments: JSON.stringify(input) },
                },
              ],
            },
          },
        ],
      }),
    ),
  );
}
const find = (question: string) =>
  findGoal(question, 'fake-raon-key', new AbortController().signal);

afterEach(() => vi.unstubAllGlobals());

it('준비 중인 기업과 직무를 밝히면 목표를 돌려준다', async () => {
  mockTool('set_target', { company: '토스', role: '디자이너' });
  expect(await find('토스 디자이너 준비 중이야')).toEqual({
    company: '토스',
    role: '디자이너',
  });
});

it('말하지 않은 회사를 지어내거나 직무를 회사로 적으면 직무만 남긴다', async () => {
  mockTool('set_target', { company: '무신사', role: '백엔드' });
  expect(await find('백엔드 준비 중이야')).toEqual({ role: '백엔드' });
  mockTool('set_target', { company: '백엔드' });
  expect(await find('백엔드 준비 중이야')).toEqual({ role: '백엔드' });
});

it('목표를 밝힌 말이 아니면 null이다', async () => {
  mockTool('keep_target', {});
  expect(await find('토스 문제 찾아줘')).toBeNull();
});

it.each([{}, { company: '' }, { company: '토스', window: 'calendar' }])(
  '형식이 틀린 목표 %j는 받지 않는다',
  async (input) => {
    mockTool('set_target', input);
    await expect(find('토스')).rejects.toThrow();
  },
);
