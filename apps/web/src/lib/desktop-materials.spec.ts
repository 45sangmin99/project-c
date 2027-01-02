import { readFile } from 'node:fs/promises';
import {
  practiceMaterials,
  designForm,
  checkDesignSubmission,
  writtenPrompt,
} from '@project-c/contracts';
import { test, expect } from 'vitest';

test('현재 공개 편집본과 데스크톱 마지막 제출 단계의 질문과 링크 조건이 같다', async () => {
  for (const material of practiceMaterials) {
    const { id, number, brief } = material;
    if (practiceMaterials.some((m) => m.id === id && m.number > number))
      continue;
    const data = JSON.parse(
      await readFile('public/problems/' + id + '/manifest.json', 'utf8'),
    );
    if (material.kind !== 'design') {
      delete data.keywords;
      delete data.originalMarkdown;
      delete data.supplementalMarkdown;
    }
    expect(brief).toEqual(data);
    expect(designForm(material).questions.length).toBeGreaterThan(0);
    if (material.kind === 'design')
      expect(brief.submissionLinks).toHaveLength(1);
  }
});

test('공개 편집본의 파일·링크·선택 문항을 문제별로 검증한다', () => {
  expect(practiceMaterials).toHaveLength(10);
  for (const material of practiceMaterials) {
    const { kind } = material;
    const form = designForm(material);
    const answers = Array.from(
      { length: form.required },
      (_, i) => '답변 ' + i,
    );
    const payload = form.link
      ? { answers, url: 'https://example.org/work' }
      : { answers };
    expect(checkDesignSubmission(material, payload)).toBe('');
    expect(
      checkDesignSubmission(material, {
        ...payload,
        answers: answers.slice(1),
      }),
    ).toBeTruthy();
    expect(
      checkDesignSubmission(material, {
        ...payload,
        answers: [...answers, '추가', '초과'],
      }),
    ).toBeTruthy();
    if (kind === 'design' || kind === 'repository') {
      expect(form.link).toBeDefined();
      expect(checkDesignSubmission(material, { answers })).toBeTruthy();
      expect(
        checkDesignSubmission(material, { answers, url: 'javascript:void(0)' }),
      ).toBeTruthy();
      expect(
        checkDesignSubmission(material, {
          answers,
          url: 'https://user:pass@example.org/',
        }),
      ).toBeTruthy();
    } else {
      expect(form.link).toBeUndefined();
      expect(
        checkDesignSubmission(material, {
          answers,
          url: 'https://example.org/',
        }),
      ).toBeTruthy();
    }
    if (kind === 'brief') {
      expect(form.required).toBe(1);
      expect(form.questions).toEqual([
        'AI Agent 시스템 프롬프트',
        '설계 근거 문서',
      ]);
      expect(
        checkDesignSubmission(material, { answers: [...answers, '선택 이유'] }),
      ).toBe('');
    }
    if (material.id === 'opensurvey-list' && material.number === 2) {
      expect(form.interview).toBe(true);
      expect(form.required).toBe(4);
      expect(form.questions[0]).toContain('GET /surveys');
      expect(form.questions[1]).toContain('첫 페이지');
      expect(form.questions[2]).toContain('제휴 설문만 종료');
      expect(form.questions[3]).toContain('선택을 바꿀');
    } else if (kind === 'files' || kind === 'repository') {
      expect(form.questions).toEqual([writtenPrompt]);
    }
    if (kind === 'files') expect(material.brief.acceptFiles).toBe(true);
    if (kind !== 'design') expect(form.criteria).toBeUndefined();
  }
});
