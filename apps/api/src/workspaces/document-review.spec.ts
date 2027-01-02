import { expect, test } from 'vitest';
import { storedGrade, storedReview, replayNotes } from '@project-c/contracts';
import {
  scoreDocuments,
  documentNotes,
  prepareDocuments,
} from './document-review.js';
const code = [
  { text: 'main.py:app = FastAPI()', source: 'main.py:1', turn: 0 },
  {
    text: 'tests/test_main.py:assert body',
    source: 'tests/test_main.py:1',
    turn: 0,
  },
];
const prompts = [
  '수정 전후 같은 질문을 반복해서 이전 답변이 남는지 확인해 줘.',
];
test('OfficeAgent 제출에서 각 지표를 분리하고 저장된 판정을 같은 원문에만 복원한다', async () => {
  const requests: string[] = [];
  const ask = async (prompt: string) => {
    requests.push(prompt);
    if (prompt.includes('\nU')) expect(prompt).not.toContain(prompts[0]);
    if (prompt.includes('\nP')) expect(prompt).not.toContain('main.py');
    if (prompt.includes('\nT7')) expect(prompt).toContain('assert body');
    return { A: 1, B: prompt.includes('\nT5') ? 0 : 1 };
  };
  const plan = await prepareDocuments(prompts, ask);
  const { grade, office } = await scoreDocuments(
    prompts,
    '서술 답안',
    code,
    'submission',
    plan,
    ask,
  );
  expect(new Set(requests).size).toBe(12);
  expect(grade.scores).toEqual({ 기술: 82, 의도: 100, 인지: 100 });
  expect(grade.feedback.기술).toContain('모델 호출 횟수');
  const saved = storedReview.parse({ ...grade, office });
  expect(storedGrade.parse(saved)).toEqual(grade);
  const notes = documentNotes(office, [{ prompt: prompts[0], reply: '확인' }]);
  expect(replayNotes.parse({ notes }).notes).toHaveLength(1);
  expect(documentNotes(office, [{ prompt: '다른 기록', reply: '' }])).toEqual(
    [],
  );
});
test('근거가 범위를 벗어나면 점수를 만들지 않는다', async () => {
  await expect(
    scoreDocuments(
      [],
      '답안',
      code,
      'submission',
      await prepareDocuments([]),
      async () => ({
        A: 2,
        B: 1,
      }),
    ),
  ).rejects.toThrow('invalid reference');
});

test('대화의 빈 근거를 한 번 묻고 서술형으로 보완한 경로를 보존한다', async () => {
  const plan = await prepareDocuments(prompts, async (p) => ({
    A: 1,
    B: p.includes('\nP2') ? 0 : 1,
  }));
  expect(plan.question).toContain('두 요청');
  expect(plan.question).not.toContain('문서가 늘거나');
  const { office } = await scoreDocuments(
    prompts,
    '답변',
    code,
    'submission',
    plan,
    async (p) => ({ A: 1, B: p.includes('\nP2') ? 2 : 1 }),
  );
  expect(office.plan.initial[1].evidence[1].source).toBe('');
  expect(office.checks[1].evidence[1].source).toBe('서술형 1행');
  expect(
    documentNotes(office, [{ prompt: prompts[0], reply: '' }])[0].review,
  ).toContain('보완 후 충족');
});
