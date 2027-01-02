import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { AdeReplay } from './ade-replay';
import { test, expect } from 'vitest';
import { personalReplay, turnHint } from './personal';
import type { AttemptReplay } from '@project-c/contracts';

const replay: AttemptReplay = {
  problemId: 'musinsa',
  provider: 'antigravity',
  model: 'Claude Sonnet',
  partial: false,
  turns: [
    { prompt: '첫 요청', reply: '첫 답변' },
    { prompt: '두 번째 요청', reply: '' },
  ],
  notes: [
    {
      turn: 2,
      mark: '?!',
      title: '검증 추가',
      review: '실패 여부를 확인해요.',
      retry: '경계를 확인해 줘.',
    },
  ],
  answer: '직접 작성한 설명',
  file: 'app.py',
  grade: {
    scores: { 기술: 67, 의도: 71, 인지: 89 },
    feedback: { 기술: '기술 조언', 의도: '의도 조언', 인지: '인지 조언' },
    summary: '요약',
    next: '다음 행동',
  },
};
test('제출자의 실제 평가와 대화만 연결하고 서술형 답안은 마지막에 표시한다', () => {
  const data = personalReplay('one', replay, 'print(1)');
  expect(data.icon).toBe('claude.svg');
  expect(data.steps).toHaveLength(3);
  expect(data.steps[0]).toMatchObject({
    prompt: '첫 요청',
    replies: ['첫 답변'],
  });
  expect(data.steps[1]).toMatchObject({
    mark: '?!',
    retry: '경계를 확인해 줘.',
  });
  expect(data.steps[1]).not.toHaveProperty('gain');
  expect(data.steps[2]).toMatchObject({
    prompt: replay.answer,
    review: '인지 조언',
  });
  expect(data.exit).toBe('/problems/musinsa/solve?attempt=one');
});
test('체험 복기에서 나오면 회원의 최신 결과가 아니라 같은 체험으로 돌아간다', () => {
  const data = personalReplay('trial-one', replay, 'print(1)', true);
  expect(data.exit).toBe('/problems/musinsa/solve?trial=trial-one');
  expect(data.steps.at(-1)?.prompt).toBe(replay.answer);
});
test('AI 기록이 없는 제출에는 서술형 답안만 남긴다', () => {
  const data = personalReplay('two', { ...replay, turns: [], notes: [] }, null);
  expect(data.steps).toHaveLength(1);
  expect(data.steps[0].prompt).toBe(replay.answer);
});

test('설명이 도착하기 전에도 요청에 맞는 확인 방법을 제시한다', () => {
  expect(turnHint('테스트 실행', '통과').review).toContain('기대값');
  expect(turnHint('캐시를 붙여 줘', '적용').review).toContain('다른 문서');
  expect(turnHint('실행', '').review).toContain('저장된 답변이 없어');
});

test('문서 과제는 채점에 인용된 요청까지 모두 별도 판정을 기다린다', () => {
  const office = {
    plan: { initial: [], reason: '질문 근거' },
    checks: [],
  } as unknown as AttemptReplay['office'];
  const { steps } = personalReplay('one', { ...replay, office }, null);
  expect(steps.slice(0, 2)).toMatchObject([
    { pendingVerdict: true, mark: '…' },
    { pendingVerdict: true, mark: '…', gradeEvidence: replay.notes[0].review },
  ]);
  expect(steps[2]).not.toHaveProperty('pendingVerdict');
});

test('세션으로 돌아오면 기존 번호를 유지하고 서술형은 분리한다', () => {
  const turns = ['main', 'fork', 'main'].map((sessionId) => ({
    sessionId,
    prompt: '요청',
    reply: '답변',
  }));
  const { steps } = personalReplay('one', { ...replay, turns }, null);
  expect(steps.map((s) => ('session' in s ? s.session : null))).toEqual([
    1,
    2,
    1,
    null,
  ]);
});

test('ADE 복기는 대화 세션과 판정, 파일을 유지하고 실행 가능한 입력이나 외부 이미지를 넣지 않는다', () => {
  const turns = ['main', 'fork', 'main'].map((sessionId) => ({
    sessionId,
    prompt: '요청',
    reply: '`code` ![이미지](https://example.org/probe)',
  }));
  const data = {
    ...personalReplay('one', { ...replay, turns }, 'print(1)'),
    problem: {
      id: 'musinsa',
      title: '문제',
      request: '요구사항',
      sections: [],
    },
  };
  const html = renderToStaticMarkup(
    createElement(AdeReplay, { data, initial: 2 }),
  );
  expect(html).toContain('data-ade');
  expect(html).toContain('세션 1 · 복귀');
  expect(html).toContain('아쉬운 판단');
  expect(html).toContain('제출 파일');
  expect(html).not.toContain('https://example.org/probe');
  expect(html).not.toContain('<textarea');
});

test('서술형 복기는 부족한 이해 근거와 다음 행동을 각각 한 번 보여준다', () => {
  const tip = '대안의 한계를 비교해 보세요.';
  const office = {
    plan: { initial: [], reason: '질문 근거' },
    checks: [
      {
        id: 'U2',
        title: '선택의 근거와 한계',
        pass: false,
        points: 12,
        tip,
        evidence: [{ criterion: '비교 기준', source: '' }],
      },
    ],
  } as unknown as AttemptReplay['office'];
  const data = {
    ...personalReplay('one', { ...replay, office }, null),
    problem: {
      id: 'officeagent-documents',
      title: '문제',
      request: '요구사항',
      sections: [],
    },
  };
  const html = renderToStaticMarkup(
    createElement(AdeReplay, { data, initial: 3 }),
  );
  const pending = renderToStaticMarkup(
    createElement(AdeReplay, { data, initial: 1 }),
  );
  expect(pending).toContain('전체 대화를 함께 검토하고 있어요');
  expect(pending).not.toContain('적절한 판단');
  expect(pending).not.toContain('요청과 결과 비교하기');
  expect(html).toContain('제출 코드와 답안을 대조하고 있어요');
  expect(html).toContain('비교 기준');
  expect(html.split(tip)).toHaveLength(2);
  expect(html).not.toContain('>끝<');
  expect(html).not.toContain('기술 조언');
  expect(html).not.toContain('다음 행동');
});
