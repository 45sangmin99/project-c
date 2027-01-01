import { expect, test } from 'vitest';
import { generationDashboard, generationDetail } from '@project-c/contracts';
import { createGenerationPreview } from './generation-preview';

test('테스트 문제 생성·업로드·삭제는 현재 화면의 예시에만 적용한다', () => {
  const session = createGenerationPreview();
  const id = crypto.randomUUID();
  session.send({
    action: 'create',
    kind: 'auto',
    assessment: 'knowledge',
    prompt: '고객 문의',
    ids: [],
    level: '중급',
    key: id,
  });
  expect(
    generationDetail.parse(session.load(id)).draft?.candidate.questions,
  ).toHaveLength(3);
  session.send({ action: 'publish', key: crypto.randomUUID(), id });
  expect(generationDashboard.parse(session.load()).jobs[0].state).toBe(
    'PUBLISHED',
  );
  expect(
    generationDashboard.parse(createGenerationPreview().load()).jobs,
  ).toHaveLength(0);
  session.send({
    action: 'delete',
    state: 'PUBLISHED',
    key: crypto.randomUUID(),
    id,
  });
  expect(session.load(id)).toBeUndefined();
});
