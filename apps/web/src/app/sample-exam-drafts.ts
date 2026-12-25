import {
  createExamValues,
  type ExamDraft,
  type ModelOptions,
} from '@/components/company/exam-draft';
import { sampleCompanyAccount } from './sample-account';
import { sampleExams } from './sample-exams';

// 화면을 잡기 위한 예시 값이다. 시험 API가 생기면 이 파일을 지운다.

/** 요금제와 관계없이 모든 지원자가 쓸 수 있는 모델 */
export const sampleModelOptions: ModelOptions = {
  'claude-code': ['Claude Sonnet 5.6'],
  codex: ['[Codex 모델 이름]'],
};

export const sampleExamDrafts: readonly ExamDraft[] = sampleExams
  .filter(({ state }) => state === 'draft')
  .map((exam) => ({
    id: exam.id,
    values: {
      ...createExamValues(sampleModelOptions),
      name: exam.name,
      problemId: exam.problemId,
      startsOn: exam.startsOn,
      endsOn: exam.endsOn,
      weights: exam.weights,
      applicantNames: exam.applicants.map(({ name }) => name),
    },
    savedOn: '2027-01-11',
    savedBy: sampleCompanyAccount.name,
  }));
