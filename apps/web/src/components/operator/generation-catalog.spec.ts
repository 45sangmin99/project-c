import { expect, test } from 'vitest';
import { generationDashboard, generationPageSize } from '@project-c/contracts';
import { initialCatalog, pageGenerationPreview } from './generation-catalog';
import { createGenerationPreview } from './generation-preview';

function example(count: number) {
  const session = createGenerationPreview();
  session.send({
    action: 'create',
    kind: 'auto',
    assessment: 'knowledge',
    prompt: '고객 문의',
    ids: [],
    level: '중급',
    key: crypto.randomUUID(),
  });
  const data = generationDashboard.parse(session.load());
  data.jobs = Array.from({ length: count }, (_, index) => ({
    ...data.jobs[0],
    id: crypto.randomUUID(),
    title: '질문 ' + (index + 1),
  }));
  return data;
}

test('최근 200건 밖의 공개 문제도 검색하고 삭제된 버전은 제외한다', () => {
  const data = example(203);
  data.jobs[200].state = 'PUBLISHED';
  data.jobs[200].title = '월말 PDF 분석';
  data.jobs[200].assessment = 'professional';
  data.jobs[201].state = 'SUPERSEDED';
  data.jobs[202].title = '기초 PDF 읽기';
  const result = pageGenerationPreview(data, {
    ...initialCatalog,
    view: 'public',
    q: ' pdf ',
    assessment: 'professional',
  });
  expect(result.jobs).toEqual([data.jobs[200]]);
  expect(result.catalog).toMatchObject({
    all: 202,
    draft: 201,
    public: 1,
    total: 1,
  });
  const drafts = pageGenerationPreview(data, {
    ...initialCatalog,
    view: 'draft',
    q: 'pdf',
  });
  expect(drafts.jobs).toEqual([data.jobs[202]]);
});

test('마지막 페이지의 유일한 초안을 삭제하면 이전 페이지를 보여준다', () => {
  const data = example(generationPageSize + 1);
  const filter = { ...initialCatalog, view: 'draft' as const, page: 2 };
  const before = pageGenerationPreview(data, filter);
  expect(before.jobs).toHaveLength(1);
  data.jobs[generationPageSize].state = 'SUPERSEDED';
  const after = pageGenerationPreview(data, filter);
  expect(after.catalog).toMatchObject({ page: 1, total: generationPageSize });
  expect(after.jobs).toHaveLength(generationPageSize);
  expect(after.jobs).not.toContainEqual(before.jobs[0]);
});
