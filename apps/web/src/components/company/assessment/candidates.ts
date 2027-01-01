import {
  SKILLS,
  type Assessment,
  type Attempt,
  type Skill,
} from '@project-c/contracts';
import { calculateTotal, type SkillScores } from '../../report/skills';
import type { CompanyExam } from '../exam';
import type { ApplicantResult } from '../applicant-result';
import { scoreAssessment, type AssessmentScore } from './scoring';
import { getAttempts, type Workspace } from './workspace';

// 과거 시험의 확정 점수는 원래의 배점 그대로 표시한다. 새 루브릭으로 역산하지 않는다.
export type CandidateScore = Pick<
  AssessmentScore,
  'total' | 'skills' | 'unmet' | 'pending' | 'items'
> & {
  readonly explanations?: Readonly<Record<Skill, string>>;
};

export interface Candidate {
  readonly stage: Attempt['status'] | 'invited' | 'withdrawn';
  readonly finishedOn?: string;
  readonly inviteToken?: string;
  readonly person: Assessment['applicants'][number];
  readonly latest?: Attempt;
  readonly submitted?: Attempt;
  readonly score: CandidateScore | null;
}

/** 재응시가 진행 중이면 직전 제출 점수와 시험일을 같이 표시한다. */
export function getCandidates(
  workspace: Workspace,
  exam: Assessment,
  /** 동의를 철회해 기록을 지운 지원자의 ID */
  withdrawn: readonly string[] = [],
): Candidate[] {
  return exam.applicants.map((person) => {
    const attempts = getAttempts(workspace, exam, person.id);
    const submitted = attempts.find((item) => item.submittedAt !== null);
    return {
      person,
      latest: attempts.at(0),
      stage: withdrawn.includes(person.id)
        ? 'withdrawn'
        : (attempts[0]?.status ?? 'invited'),
      submitted,
      score: submitted ? scoreAssessment(exam, submitted.results) : null,
    };
  });
}

function recordedScore(points: number) {
  return { points, maxPoints: 100, percent: points };
}

export function standardCandidates(
  exam: CompanyExam,
  results: readonly ApplicantResult[],
): Candidate[] {
  const byId = new Map(results.map((row) => [row.id, row]));
  return exam.applicants.map((applicant) => {
    const original = applicant.hasWithdrawn
      ? undefined
      : byId.get(applicant.id);
    const { id, name, finishedOn, inviteToken, state, hasWithdrawn } =
      applicant;
    const stage = hasWithdrawn
      ? 'withdrawn'
      : state === 'not-started'
        ? 'invited'
        : state === 'completed'
          ? original
            ? 'completed'
            : 'pending'
          : state === 'grading'
            ? 'grading'
            : 'in-progress';
    function explanation(skill: Skill) {
      return (
        original?.criteria[skill].map((item) => item.explanation).join(' ') ??
        ''
      );
    }
    const scores = original?.scores;
    return {
      person: { id, name },
      stage,
      finishedOn: finishedOn ?? undefined,
      inviteToken: stage === 'invited' ? (inviteToken ?? undefined) : undefined,
      score: scores
        ? {
            pending: false,
            items: [],
            unmet: [],
            explanations: {
              설계: explanation('설계'),
              결과물: explanation('결과물'),
              '리소스 활용': explanation('리소스 활용'),
              이해도: explanation('이해도'),
              검증: explanation('검증'),
              소통: explanation('소통'),
            },
            total: recordedScore(calculateTotal(scores, exam.weights)),
            skills: {
              설계: recordedScore(scores.설계),
              결과물: recordedScore(scores.결과물),
              '리소스 활용': recordedScore(scores['리소스 활용']),
              이해도: recordedScore(scores.이해도),
              검증: recordedScore(scores.검증),
              소통: recordedScore(scores.소통),
            },
          }
        : null,
    };
  });
}

export function sortCandidates(
  rows: readonly Candidate[],
  order: string,
): Candidate[] {
  const sorted = [...rows];
  switch (order) {
    case 'name':
      return sorted.sort((a, b) =>
        a.person.name.localeCompare(b.person.name, 'ko'),
      );
    case 'score':
      return sorted.sort(
        (a, b) => (b.score?.total.points ?? -1) - (a.score?.total.points ?? -1),
      );
    case 'date':
      return sorted.sort((a, b) =>
        (b.submitted?.submittedAt ?? b.finishedOn ?? '').localeCompare(
          a.submitted?.submittedAt ?? a.finishedOn ?? '',
        ),
      );
    default:
      return sorted;
  }
}

export interface SkillProfile {
  readonly strength: readonly Skill[];
  readonly weakness: readonly Skill[];
  readonly radar: SkillScores | null;
}

export function skillProfile(score: CandidateScore): SkillProfile {
  const measured = SKILLS.flatMap((skill) => {
    const value = score.skills[skill].percent;
    // 동일하게 표시되는 점수는 공동 최고·최저로 취급한다.
    return value === null
      ? []
      : [{ skill, value: Math.round(value * 10) / 10 }];
  }).sort((a, b) => b.value - a.value);
  const high = measured.at(0)?.value;
  const low = measured.at(-1)?.value;
  const namesAt = (points: number | undefined) =>
    score.pending || high === low
      ? []
      : measured.filter((row) => row.value === points).map((row) => row.skill);
  return {
    strength: namesAt(high),
    weakness: namesAt(low),
    radar: radarScores(score),
  };
}

// 미배점이나 보류 역량을 0점으로 그리지 않는다.
function radarScores(score: CandidateScore): SkillScores | null {
  const {
    설계,
    결과물,
    '리소스 활용': resources,
    이해도,
    검증,
    소통,
  } = score.skills;
  if (
    설계.percent === null ||
    결과물.percent === null ||
    resources.percent === null ||
    이해도.percent === null ||
    검증.percent === null ||
    소통.percent === null
  ) {
    return null;
  }
  const round = (value: number) => Math.round(value * 10) / 10;
  return {
    설계: round(설계.percent),
    결과물: round(결과물.percent),
    '리소스 활용': round(resources.percent),
    이해도: round(이해도.percent),
    검증: round(검증.percent),
    소통: round(소통.percent),
  };
}

export function describeApproach(attempt: Attempt): string {
  const records = attempt.traces.filter((t) => t.actor === 'applicant');
  const files = new Set(
    records
      .filter((t) => t.type === 'file-read')
      .map((t) => t.fileName)
      .filter(Boolean),
  );
  const prompts = records.filter((t) => t.type === 'prompt');
  const request = prompts.at(-1)?.input.trim();
  const response = records.find((t) => t.type === 'answer')?.output.trim();
  const summary = records.find((t) => t.type === 'submission')?.output.trim();
  const quote = request || response || summary;
  const activity = [
    files.size ? '자료 ' + files.size + '개 열람' : '',
    prompts.length ? 'AI 요청 ' + prompts.length + '회' : '',
    records.some((t) => t.type === 'file-edit') ? '답안 수정' : '',
  ]
    .filter(Boolean)
    .join(' · ');
  if (!quote) {
    return activity || '풀이 방식을 확인할 기록이 없습니다.';
  }
  const source = request
    ? '마지막 AI 요청'
    : response
      ? '제출 후 답변'
      : '제출 내용';
  return [
    activity,
    source +
      ' “' +
      (quote.length > 160 ? quote.slice(0, 160) + '…' : quote) +
      '”',
  ]
    .filter(Boolean)
    .join('\n');
}

export function explainSkill(score: CandidateScore, skill: Skill): string {
  if (score.explanations) {
    return score.explanations[skill];
  }
  const items = score.items.filter(
    (item) =>
      item.criterion.skill === skill && item.result.rate !== 'not-applicable',
  );
  if (!items.length) {
    return score.skills[skill].maxPoints
      ? '모든 항목이 제외되어 재검토가 필요합니다.'
      : '이 평가에서 배점하지 않은 역량입니다.';
  }
  return items
    .map(
      (item) =>
        (items.length > 1 ? item.problem.title + ' · ' : '') +
        item.result.reasoning,
    )
    .join('\n');
}
