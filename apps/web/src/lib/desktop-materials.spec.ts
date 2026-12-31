import { readFile } from 'node:fs/promises';
import { practiceMaterials, designForm } from '@project-c/contracts';
import { test, expect } from 'vitest';

test('현재 공개 편집본과 데스크톱 마지막 제출 단계의 질문과 링크 조건이 같다', async () => {
  for (const material of practiceMaterials) {
    const { id, number, brief } = material;
    if (practiceMaterials.some((m) => m.id === id && m.number > number))
      continue;
    const data = JSON.parse(
      await readFile('public/problems/' + id + '/manifest.json', 'utf8'),
    );
    expect(brief).toEqual(data);
    expect(designForm(material).questions.length).toBeGreaterThan(0);
    expect(brief.submissionLinks).toHaveLength(1);
  }
});
