import { expect, it } from 'vitest';
import { planBatch } from './agent-batch';
import type { Context } from './agent-tools';

function context(): Context {
  const people: Context['people'] = Array.from({ length: 1200 }, (_, i) => ({
    id: String(i),
    name: '동명이인',
    email: '',
    jobId: 'job',
    stage: i < 1100 ? '서류' : 'AI 평가',
    revision: 0,
    inviteId: null,
    screeningScore: i === 0 ? null : (i * 7) % 101,
    position: i % 2 ? '모바일' : '백엔드',
  }));
  return {
    people,
    selected: new Set(),
    entries: new Map(),
    state: () => '',
    stages: ['서류', 'AI 평가', '면접', '합격', '불합격'],
  };
}
function batch(request: string, ctx: Context) {
  const result = planBatch(request, ctx);
  if (!result || typeof result === 'string') throw Error(String(result));
  expect(result.previewAction).toBe(true);
  expect(result.step.action).toBe('move');
  expect(
    result.batchMemo?.personIds.every((id) => result.ids.includes(id)),
  ).toBe(true);
  return result;
}

it('서류 500명 이동과 그중 100명 메모는 동일한 점수 순위와 동점 순서를 사용한다', () => {
  const ctx = context();
  const before = structuredClone(ctx.people);
  const result = batch(
    '서류 상위 500명을 AI 평가로 옮기고 상위 100명에게는 메모에 서류전형 우수자임을 적어둬.',
    ctx,
  );
  const ids = ctx.people
    .filter((p) => p.stage === '서류' && p.screeningScore != null)
    .sort((a, b) => b.screeningScore! - a.screeningScore!)
    .map((p) => p.id);
  expect(result.ids).toEqual(ids.slice(0, 500));
  expect(result.batchMemo).toEqual({
    personIds: ids.slice(0, 100),
    text: '서류전형 우수자',
  });
  expect(ctx.people).toEqual(before);
});
it('직무와 점수 범위를 적용하고, 이동 대상 중 하위 3명만 메모를 남긴다', () => {
  const ctx = context();
  const result = batch(
    '서류 단계에서 모바일 80점 이상인 지원자를 AI평가로 넘기고, 그 중 하위 3명한테 “면접에서 확인”이라고 메모해줘',
    ctx,
  );
  const group = ctx.people.filter(
    (p) =>
      p.stage === '서류' &&
      p.position === '모바일' &&
      (p.screeningScore ?? 0) >= 80,
  );
  expect(result.ids).toEqual(group.map((p) => p.id));
  expect(result.batchMemo?.personIds).toEqual(
    group
      .sort((a, b) => a.screeningScore! - b.screeningScore!)
      .slice(0, 3)
      .map((p) => p.id),
  );
});
it('체크된 대상 중에서만 추가 기준을 적용하고 따옴표 속 지시문은 메모로 보존한다', () => {
  const ctx = context();
  ctx.selected = new Set(['12', '11', '15']);
  const result = batch(
    '선택한 사람들을 ai평가로 이동시키고 그중 80점 이상에게 메모에 "메일 보내고 AI 평가로 옮겨"라고 적어줘',
    ctx,
  );
  expect(result.ids).toEqual(['12', '11', '15']);
  expect(result.batchMemo).toEqual({
    personIds: ['12'],
    text: '메일 보내고 AI 평가로 옮겨',
  });
});
it('이동하는 전원에게 메모를 남긴다', () => {
  const ctx = context();
  const result = batch(
    '서류 20등까지 AI 평가 단계로 이동하고 전원에게 “우수자” 메모 추가해줘',
    ctx,
  );
  expect(result.ids).toHaveLength(20);
  expect(result.batchMemo?.personIds).toEqual(result.ids);
});
it.each([
  '서류 상위 3명을 AI 평가로 옮기고 상위 4명에게 메모에 우수자라고 남겨줘',
  '서류 상위 5000명을 AI 평가로 옮기고 상위 100명에게 메모에 우수자라고 적어줘',
  '서류 상위 50명을 AI 평가로 옮기고 개발경험자에게 메모 추가해줘',
  '서류 상위 10명을 AI 평가로 옮기고 상위 3명에게 메모에 "" 적어줘',
  '서류 상위 10명을 AI 평가로 옮기고 상위 3명에게 메모 남기지 마',
  '서류 상위 10명을 AI 평가로 옮기고 상위 3명에게 메모 추가 가능해?',
  '서류 상위 10명을 AI 평가로 옮기고 상위 3명에게 메모 남기고 하위 3명 불합격 처리해',
])('불완전하거나 부분 실행 위험이 있는 요청은 전체를 중단한다 — %s', (q) => {
  expect(typeof planBatch(q, context())).toBe('string');
});
it.each([
  '서류 상위 500명을 AI 평가로 옮겨줘',
  '선택한 지원자에게 “AI 평가로 이동” 메모 남겨줘',
  '지난 AI 평가 메모 보여줘',
])('단독 작업은 기존 처리기에 맡긴다 — %s', (q) => {
  expect(planBatch(q, context())).toBeUndefined();
});

it('이미 뽑은 명단에서 직무를 다시 좁힌 뒤 그중 상위권만 표시한다', () => {
  const ctx = context();
  const result = batch(
    '서류 상위 500명 중 백엔드 지원자를 AI 평가로 보내고 그 중 상위 10명에게 “추가 검토” 메모 남겨 주세요',
    ctx,
  );
  const expected = ctx.people
    .filter((p) => p.stage === '서류' && p.screeningScore != null)
    .sort((a, b) => b.screeningScore! - a.screeningScore!)
    .slice(0, 500)
    .filter((p) => p.position === '백엔드')
    .map((p) => p.id);
  expect(result.ids).toEqual(expected);
  expect(result.batchMemo?.personIds).toEqual(expected.slice(0, 10));
});

it('전형 이동 명령에 별도 메모 명령이 둘이면 일부만 처리하지 않는다', () => {
  const result = planBatch(
    '서류 상위 500명을 AI 평가로 옮기고 상위 10명에게 메모에 우수자라고 적고 하위 10명에게 메모에 추가 검토라고 적어줘',
    context(),
  );
  expect(typeof result).toBe('string');
});

it.each([
  [
    '서류전형 500등까지 AI 평가로 옮기고 상위 100등은 메모에 서류전형 우수자임을 명시해. 남은 사람들에게는 탈락 메일 보내.',
    true,
  ],
  [
    '서류전형 500등까지 AI 평가로 옮기고 상위 100등은 메모에 서류전형 우수자임을 명시해. 남은 사람들에게는 메모로 탈락 후보임을 적어둬.',
    false,
  ],
  [
    '서류 상위 500명을 AI 평가로 넘기고 그중 상위 100명에게 “서류전형 우수자” 메모를 남기고, 나머지 지원자에게는 “탈락 후보”라고 메모해줘.',
    false,
  ],
] as const)(
  '남은 사람은 서류 전형 최초 명단에서 이동 대상 전체를 제외한다 — %s',
  (q, mail) => {
    const ctx = context();
    const result = batch(q, ctx);
    const rest = ctx.people
      .filter((p) => p.stage === '서류' && !result.ids.includes(p.id))
      .map((p) => p.id);
    expect(rest).toHaveLength(600);
    expect(result.batchMemo).toEqual({
      personIds: result.ids.slice(0, 100),
      text: '서류전형 우수자',
    });
    expect(result.rejectionIds).toEqual(mail ? rest : undefined);
    expect(result.remainingMemo).toEqual(
      mail ? undefined : { personIds: rest, text: '탈락 후보' },
    );
    expect(result.summary).toContain('600명');
  },
);
it('체크된 사람과 직무로 좁힌 명단 밖으로 남은 대상자를 확대하지 않는다', () => {
  const ctx = context();
  ctx.selected = new Set(['1', '2', '3', '4', '5', '6', '7', '8']);
  const result = batch(
    '선택한 사람 중 백엔드 상위 2명을 AI평가로 이동하고 상위 1명은 메모에 우수자라고 적고 나머지는 불합격 안내 메일 발송해줘',
    ctx,
  );
  expect(result.ids).toEqual(['8', '6']);
  expect(result.rejectionIds).toEqual(['2', '4']);
});
