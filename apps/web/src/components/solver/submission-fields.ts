import type { PracticeManifest } from '../../lib/practice-catalog';

export type SubmissionField =
  | {
      readonly kind: 'answer';
      readonly label: string;
      readonly optional?: boolean;
      readonly maxLength?: number;
      readonly format?:
        'text' | 'english' | 'integer' | 'decimal' | 'json-array';
    }
  | {
      readonly kind: 'choice';
      readonly label: string;
      readonly optional?: boolean;
      readonly options: readonly string[];
      readonly multiple: boolean;
    }
  | ({ readonly kind: 'url' } & PracticeManifest['submissionLinks'][number]);

/** 지문에서 답변을 받기로 한 질문만 원래 순서로 사용한다. */
export function getSubmissionFields(
  practice?: Pick<PracticeManifest, 'sections' | 'submissionLinks'>,
): SubmissionField[] {
  if (!practice) return [];
  const answers = practice.sections.flatMap<SubmissionField>(
    ({ collectAnswers, intro, items }) => {
      if (!collectAnswers) return [];
      if (collectAnswers === true) {
        return items.map((label) => ({ kind: 'answer', label }));
      }
      const { format, optional, maxLength } = collectAnswers;
      if (format === 'single' || format === 'multiple') {
        if (!intro) throw Error('선택 문항에 질문이 없습니다.');
        return [
          {
            kind: 'choice',
            label: intro,
            options: items,
            multiple: format === 'multiple',
            optional,
          },
        ];
      }
      return items.map((label) => ({
        kind: 'answer',
        label,
        format,
        optional,
        maxLength,
      }));
    },
  );
  return [
    ...answers,
    ...practice.submissionLinks.map((link): SubmissionField => ({
      kind: 'url',
      ...link,
    })),
  ];
}

export function submissionError(field: SubmissionField, input: string): string {
  const value = input.trim();
  if (!value && field.optional) return '';
  if (field.kind === 'choice') {
    const selected = value.split('\n');
    if (
      (!field.multiple && selected.length > 1) ||
      new Set(selected).size !== selected.length ||
      selected.some((option) => !field.options.includes(option))
    ) {
      return field.multiple
        ? '해당하는 항목을 선택해주세요.'
        : '한 항목을 선택해주세요.';
    }
    return '';
  }
  if (field.kind === 'answer') {
    if (!value) return '답변을 입력해주세요.';
    if (field.format === 'json-array') {
      try {
        const result: unknown = JSON.parse(value);
        if (!Array.isArray(result) || result.length === 0)
          return '항목을 담은 JSON 배열을 입력해주세요.';
      } catch {
        return 'JSON 문법을 확인해주세요.';
      }
    }
    if (field.maxLength && input.length > field.maxLength)
      return field.maxLength + '자 이내로 입력해주세요.';
    if (field.format === 'english' && !/^[a-zA-Z ]+$/.test(input))
      return '영문자와 공백만 입력해주세요.';
    if (field.format === 'integer' && !/^\d+$/.test(input))
      return '숫자만 입력해주세요.';
    if (field.format === 'decimal' && !/^\d+(?:\.\d+)?$/.test(input))
      return '초 단위 숫자를 입력해주세요. 소수점을 쓸 수 있습니다.';
    return '';
  }
  if (!value) return '링크를 입력해주세요.';
  const url = URL.parse(value);
  if (
    !url ||
    !['http:', 'https:'].includes(url.protocol) ||
    !/^https?:\/\//i.test(value)
  ) {
    return 'http 또는 https로 시작하는 링크를 입력해주세요.';
  }
  const host = url.hostname.replace(/\.+$/, '');
  for (const excluded of field.excludedHosts ?? []) {
    if (host === excluded || host.endsWith('.' + excluded)) {
      return excluded === 'drive.google.com'
        ? '구글 드라이브 링크는 제출할 수 없어요.'
        : excluded + ' 링크는 제출할 수 없어요.';
    }
  }
  return '';
}
