import { expect, test, vi } from 'vitest';
import { pairTurns, coachingTurns, verifiedNotes } from './attempt-replay.js';
import { WorkspaceAnalysisService } from './workspace-analysis.service.js';
import type { WorkspaceStore } from './workspace-store.js';
import type { WorkspaceStorage } from './workspace-storage.js';
import type { WorkspaceEvents } from './workspace-events.js';

test('요청 ID로만 연결하고 담당자 대화와 고아 응답은 제외한다', () => {
  expect(
    pairTurns([
      { role: 'user', requestId: '1', text: '질문 A' },
      { role: 'staff', requestId: '1', text: '담당자' },
      { role: 'user', requestId: '2', text: '질문 B' },
      { role: 'agent', requestId: '1', text: '답변 A' },
      { role: 'agent', requestId: '3', text: '다른 답변' },
    ]),
  ).toEqual({
    turns: [
      { prompt: '질문 A', reply: '답변 A' },
      { prompt: '질문 B', reply: '' },
    ],
    partial: true,
  });
});
test('민감 정보는 코치 입력에서 제외하고 원래 순번은 유지한다', () => {
  expect(
    coachingTurns([
      { prompt: 'password=123', reply: '답변' },
      { prompt: '동시 신청을 확인해 줘', reply: 'secret=123' },
    ]),
  ).toEqual([{ turn: 2, prompt: '동시 신청을 확인해 줘', reply: '' }]);
});
test('소유권과 제출 상태를 확인하기 전에 대화 기록을 읽지 않는다', async () => {
  const owned = vi
    .fn()
    .mockRejectedValueOnce(new Error('권한 없음'))
    .mockResolvedValueOnce({ state: 'RUNNING' });
  const conversation = vi.fn();
  const service = new WorkspaceAnalysisService(
    { owned } as unknown as WorkspaceStore,
    {} as WorkspaceStorage,
    { conversation } as unknown as WorkspaceEvents,
  );
  await expect(service.replay('other', 'one')).rejects.toThrow('권한 없음');
  await expect(service.replay('owner', 'one')).rejects.toThrow();
  expect(conversation).not.toHaveBeenCalled();
});

test('최고 평가는 같은 요청에서 위험과 검증 방법, 답변에서 결과가 확인되어야 한다', () => {
  const turns = [
    {
      turn: 1,
      prompt:
        '중복 결제가 걱정돼. 같은 주문을 동시에 두 번 보내고 출금 내역을 비교해 줘.',
      reply: '두 번 출금됐어요.',
    },
  ];
  const note = {
    turn: 1,
    highlight: null,
    mark: '!!',
    title: '중복 결제를 확인했어요',
    review: '같은 주문을 두 번 보내 중복 출금을 확인했어요.',
    retry: '',
    risk: '중복 결제',
    check: '출금 내역을 비교',
    outcome: '두 번 출금됐어요',
  };
  const result = verifiedNotes(turns, { notes: [note] });
  expect(result[0]?.mark).toBe('!!');
  expect(result[0]).not.toHaveProperty('risk');
  for (const patch of [
    { risk: '' },
    { check: note.risk },
    { check: '테스트도 돌려' },
    { outcome: '확인 예정' },
  ]) {
    expect(
      verifiedNotes(turns, { notes: [{ ...note, ...patch }] })[0]?.mark,
    ).toBe('!');
  }
  expect(
    verifiedNotes(
      [{ turn: 1, prompt: '테스트도 돌려', reply: turns[0].reply }],
      { notes: [note] },
    )[0]?.mark,
  ).toBe('!');
});

test('결과가 확인되지 않은 위험은 치명적인 실수로 표시하지 않는다', () => {
  const input = [{ turn: 1, prompt: '덮어써 줘', reply: '동기화했습니다.' }];
  const note = {
    turn: 1,
    highlight: null,
    mark: '??',
    title: '변경 확인',
    review: '기존 변경을 확인하지 않았어요.',
    retry: '저장되지 않은 변경을 확인해 줘.',
    risk: '',
    check: '',
    outcome: '로컬 작업이 유실됐어요.',
  };
  expect(verifiedNotes(input, { notes: [note] })[0]?.mark).toBe('?!');
  expect(
    verifiedNotes([{ ...input[0], reply: note.outcome }], { notes: [note] })[0]
      ?.mark,
  ).toBe('??');
});

test('판정과 무관하게 원문과 해설, 결과가 연결된 구절만 강조한다', () => {
  const turns = [
    { turn: 2, prompt: '두 버전을 비교해 줘', reply: '확인할게요.' },
    { turn: 3, prompt: '진행해 줘', reply: '로컬이 7커밋 뒤처져 있어요.' },
  ];
  const highlight = {
    phrase: '두 버전을 비교',
    effect: 'improved',
    outcome: '7커밋 뒤처져',
    outcomeTurn: 3,
  };
  const note = {
    turn: 2,
    mark: '!',
    title: '버전 차이',
    review: '두 버전을 비교해서 차이를 찾았어요.',
    risk: '',
    check: '',
    outcome: '',
    retry: '',
    highlight,
  };
  const read = (patch: object) =>
    verifiedNotes(turns, { notes: [{ ...note, ...patch }] })[0];
  expect(read({})).toMatchObject({
    promptHighlight: [0, highlight.phrase.length],
  });
  for (const patch of [
    { highlight: null },
    { highlight: { ...highlight, phrase: '' } },
    { highlight: { ...highlight, phrase: '코드 차이' } },
    { highlight: { ...highlight, outcomeTurn: 2 } },
    { highlight: { ...highlight, effect: 'causedFailure' } },
    { review: '다른 행동을 설명했어요.' },
    { mark: '✓' },
  ]) {
    const result = read(patch);
    expect(result).toBeDefined();
    expect(result).not.toHaveProperty('promptHighlight');
  }
  expect(
    verifiedNotes(
      [
        { ...turns[0], prompt: '두 버전을 비교하고 다시 두 버전을 비교' },
        turns[1],
      ],
      { notes: [note] },
    )[0],
  ).not.toHaveProperty('promptHighlight');
});

test('누락은 해설만 남기고, 실제 실패로 이어진 명시적 지시는 강조한다', () => {
  const turns = [
    {
      turn: 1,
      prompt: '기존 파일을 덮어써 줘',
      reply: '로컬 변경이 유실됐어요.',
    },
  ];
  const outcome = '로컬 변경이 유실됐어요';
  const note = {
    turn: 1,
    mark: '??',
    title: '유실',
    review: '기존 파일을 덮어써 로컬 변경이 사라졌어요.',
    risk: '',
    check: '',
    outcome,
    retry: '차이를 먼저 확인해 줘.',
    highlight: {
      phrase: '기존 파일을 덮어써',
      effect: 'causedFailure',
      outcome,
      outcomeTurn: 1,
    },
  };
  expect(verifiedNotes(turns, { notes: [note] })[0]).toMatchObject({
    mark: '??',
    promptHighlight: [0, note.highlight.phrase.length],
  });
  expect(
    verifiedNotes(turns, { notes: [{ ...note, highlight: null }] })[0],
  ).not.toHaveProperty('promptHighlight');
});
