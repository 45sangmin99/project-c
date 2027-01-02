import {
  assessmentType,
  assessmentReport,
  type AssessmentCriterion,
  type ChoiceVerdict,
  type AssessmentReport,
  type BrowserAnswers,
} from '@project-c/contracts';
import { z } from 'zod';
import {
  auditLedger,
  checkCsv,
  checkShortAnswers,
  checkDecisions,
  compareRows,
  explainComparison,
  idTasks,
  selection,
} from './assessment-checks.js';

const text = z.string().trim().min(1).max(8000);
const source = z.object({
  kind: assessmentType,
  candidate: z.object({
    answerFormat: z.enum(['id-list-v1', 'decision-v1']).optional(),
    title: text,
    background: text,
    rules: z.array(text).max(20),
    questions: z.array(text).length(3),
    submission: text,
    materials: z.string().max(64000),
    rows: z.array(z.unknown()),
  }),
  data: z.object({ rows: z.array(z.unknown()).optional() }).passthrough(),
  grading: z.string(),
  correct: z.string(),
  wrong: z.string(),
});
const rubric = z.object({
  assessment: assessmentType,
  idTasks: idTasks.optional(),
  explanations: z.array(text).length(3).optional(),
  choiceNotes: z
    .array(z.array(text.max(200)).length(4).nullable())
    .length(3)
    .optional(),
  rubric: z.array(z.tuple([text, z.int().min(0).max(100), text])).length(3),
});
const result = z.object({ result: z.record(z.string(), text) });
const correct = result.extend({ explanation: text });

export function readPaper(raw: unknown) {
  const {
    kind,
    candidate,
    data,
    grading,
    correct: answer,
    wrong,
  } = source.parse(raw);
  const guide = rubric.parse(JSON.parse(grading));
  const reference = correct.parse(JSON.parse(answer));
  const negative = result.parse(JSON.parse(wrong));
  const short = candidate.answerFormat === 'id-list-v1';
  const names =
    kind === 'knowledge' || short
      ? ['1번', '2번', '3번']
      : ['기술', '의도', '인지'];
  if (
    guide.assessment !== kind ||
    short !== Boolean(guide.idTasks) ||
    (candidate.answerFormat && kind !== 'application') ||
    (candidate.answerFormat === 'decision-v1') !== Boolean(data.changes) ||
    guide.rubric.some(([, points], i) =>
      short ? points !== [0, 50, 50][i] : !points,
    ) ||
    guide.rubric.some(([name], i) => name !== names[i]) ||
    guide.rubric.reduce((s, r) => s + r[1], 0) !== 100 ||
    JSON.stringify(candidate.rows) !== JSON.stringify(data.rows ?? [])
  )
    throw new Error('채점 기준 불일치');
  const paths = kind === 'knowledge' ? ['answers.txt'] : ['report.md'];
  if (kind === 'professional' && candidate.submission.includes('corrected.csv'))
    paths.push('corrected.csv');
  return {
    kind,
    candidate,
    data,
    paths,
    explanations: guide.explanations,
    choiceNotes: guide.choiceNotes,
    idTasks: guide.idTasks,
    criteria: guide.rubric,
    reference,
    negative: negative.result,
  };
}
export type ExamPaper = ReturnType<typeof readPaper>;
export type EssayTask = {
  id: string;
  title: string;
  criterion: string;
  answer: string;
};

export function planAssessment(
  paper: ExamPaper,
  files: BrowserAnswers['files'],
) {
  const { kind, candidate, criteria, data, reference } = paper;
  const key = reference.result;
  const file = (path: string) => {
    const selected = files.filter((f) => f.path === path);
    if (selected.length !== 1 || selected[0].text.length > 40000)
      throw new Error('제출 파일 불일치');
    return selected[0].text.replace(/\r\n?/g, '\n');
  };
  const rows: AssessmentCriterion[] = [];
  const verdicts: ChoiceVerdict[] = [];
  const tasks: EssayTask[] = [];
  function objective(
    index: number,
    response: string,
    comparison?: ReturnType<typeof compareRows>,
  ) {
    const question = candidate.questions[index];
    const [prompt, ...options] = question.split('\n');
    const choices = options.map((s) => s.slice(2).trim());
    const correct = selection(question, key[index + 1 + '번']);
    const selected = /^[1-4]$/.test(response.trim())
      ? Number(response.trim())
      : null;
    const notes = paper.choiceNotes?.[index];
    const explanation = comparison
      ? explainComparison(
          comparison,
          selected ? choices[selected - 1] : undefined,
        )
      : notes
        ? [
            selected && selected !== correct ? notes[selected - 1] : '',
            notes[correct - 1],
          ]
            .filter(Boolean)
            .join(' ')
        : paper.explanations?.[index];
    if (!explanation) throw new Error('시험 해설 누락');
    verdicts.push({
      number: index + 1,
      prompt,
      choices,
      correct,
      selected,
      explanation,
      verdict:
        selected === null
          ? 'blank'
          : selected === correct
            ? 'correct'
            : 'incorrect',
    });
  }
  function essay(index: number, title: string, answer: string) {
    const points = criteria[index][1];
    const id = 'essay-' + index;
    const body = answer.trim();
    if (body)
      tasks.push({ id, title, criterion: criteria[index][2], answer: body });
    rows.push({
      id,
      title,
      source: 'raon',
      points,
      score: body ? null : 0,
      detail: body
        ? '답안에서 근거를 확인하고 있어요.'
        : '제출한 답안이 비어 있어요.',
    });
  }

  let calculation: unknown = null;
  if (kind === 'knowledge') {
    const values = file('answers.txt').split('\n');
    if (values.length > 3 && values.slice(3).some((v) => v.trim()))
      throw new Error('보기 수 불일치');
    candidate.questions.forEach((_, i) => objective(i, values[i] ?? ''));
  } else if (kind === 'application') {
    // 2번과 3번은 지시문이 들어간 Markdown도 허용한다. 선택 번호는 별도로만 비교한다.
    const report = file('report.md');
    const parts =
      /^## 1번\n([^\n]*)\n\n## 2번\n([\s\S]*?)\n\n## 3번\n([\s\S]*)$/.exec(
        report,
      );
    if (!parts && report.trim()) throw new Error('제출 형식 불일치');
    const comparison = compareRows(data, key['1번']);
    calculation = comparison;
    objective(0, parts?.[1] ?? '', comparison);
    if (paper.idTasks) {
      rows.push(
        ...checkShortAnswers(comparison, paper.idTasks, key, [
          parts?.[2] ?? '',
          parts?.[3] ?? '',
        ]),
      );
    } else if (candidate.answerFormat === 'decision-v1') {
      calculation = {
        ...comparison,
        review: checkDecisions(data, candidate.materials, comparison),
      };
      essay(0, '2번 · 원본 순위와 수치 검산', parts?.[2] ?? '');
      essay(1, '2번 · 제안과 자격 기준 대조', parts?.[2] ?? '');
      essay(2, '3번 · 정정 내역과 최종 결정', parts?.[3] ?? '');
    } else {
      essay(0, '2번 · 수치 검산', parts?.[2] ?? '');
      essay(1, '2번 · 조건 적용', parts?.[2] ?? '');
      essay(2, '3번 · 판단 근거', parts?.[3] ?? '');
    }
  } else {
    const report = file('report.md');
    if (paper.paths.includes('corrected.csv')) {
      const audit = auditLedger(data, key);
      calculation = audit;
      rows.push(checkCsv(file('corrected.csv'), audit, criteria[0][1]));
    } else essay(0, '결과물의 정확성', report);
    essay(1, '요구사항 반영', report);
    essay(2, '검증과 개선 방안', report);
  }
  return { paper, rows, choices: verdicts, tasks, calculation };
}
export type AssessmentPlan = ReturnType<typeof planAssessment>;

export function examReport(
  plan: AssessmentPlan,
  rows: AssessmentCriterion[],
  round: number,
  processing = false,
): AssessmentReport {
  const complete = rows.every((r) => r.score !== null);
  return assessmentReport.parse({
    version: 'sphinx-v1',
    round,
    assessment: plan.paper.kind,
    choices: plan.choices,
    state: complete ? 'complete' : processing ? 'processing' : 'partial',
    total:
      rows.length > 0 && complete
        ? rows.reduce((s, r) => s + (r.score ?? 0), 0)
        : null,
    rows,
  });
}
