import type { AssessmentSheet } from '@project-c/contracts';
export {
  choiceMarks,
  toAssessmentSheet,
  type AssessmentSheet,
} from '@project-c/contracts';

export const assessmentLabels = {
  knowledge: 'AI 지식평가',
  application: 'AI 활용평가',
  professional: 'AI 전문평가',
} as const;

export function questionCount(sheet: AssessmentSheet) {
  return sheet.assessment === 'professional' ? 1 : sheet.questions.length;
}

export function responseFiles(
  sheet: AssessmentSheet,
  answers: string[],
  csv = '',
) {
  const rows = sheet.questions.map((_, i) => answers[i]?.trim() ?? '');
  if (sheet.assessment === 'knowledge')
    return [{ path: 'answers.txt', text: rows.join('\n') }];
  if (sheet.assessment === 'application')
    return [
      {
        path: 'report.md',
        text: rows.map((row, i) => '## ' + (i + 1) + '번\n' + row).join('\n\n'),
      },
    ];
  return [
    { path: 'report.md', text: rows[0] },
    ...(sheet.submission.includes('corrected.csv')
      ? [{ path: 'corrected.csv', text: csv.trim() }]
      : []),
  ];
}

// 공개한 제출 형식 그대로 복원한다. 공란인 문항 때문에 답 번호가 밀리지 않게 한다.
export type AnswerFile = { path: string; text: string };
export function parseResponseFiles(
  sheet: AssessmentSheet,
  files: AnswerFile[],
) {
  const content = (path: string) =>
    files.find((file) => file.path === path)?.text.replace(/\r\n/g, '\n') ?? '';
  const choice = (value: string) =>
    /^[1-4]$/.test(value.trim()) ? value.trim() : '';
  if (sheet.assessment === 'knowledge') {
    const lines = content('answers.txt').split('\n');
    return {
      values: sheet.questions.map((_, i) => choice(lines[i] ?? '')),
      csv: '',
    };
  }
  const report = content('report.md');
  if (sheet.assessment === 'application') {
    const parts =
      /^## 1번\n([\s\S]*?)\n\n## 2번\n([\s\S]*?)\n\n## 3번\n([\s\S]*)$/.exec(
        report,
      );
    return {
      values: parts ? [choice(parts[1]), parts[2], parts[3]] : ['', report, ''],
      csv: '',
    };
  }
  return { values: [report], csv: content('corrected.csv') };
}
