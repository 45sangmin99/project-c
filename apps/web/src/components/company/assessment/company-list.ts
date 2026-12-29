import type { Assessment } from '@project-c/contracts';
import type { ApplicantResult } from '../applicant-result';
import type { CompanyExam } from '../exam';
import {
  getCandidates,
  standardCandidates,
  type Candidate,
} from './candidates';
import { localDay } from './examples';
import { isClosed, type Workspace } from './workspace';

export interface CompanyListRow {
  readonly id: string;
  readonly title: string;
  readonly status: Assessment['status'];
  readonly version?: number;
  readonly jobRole: string;
  readonly problemTitle?: string;
  readonly problemCount: number;
  readonly timeLimitMinutes: number | null;
  readonly deadline: string;
  readonly lastActivity: string | null;
  readonly isProctored: boolean;
  readonly idealCandidate?: string;
  readonly step?: Assessment['step'];
  readonly candidates: readonly Candidate[];
}

export function standardRow(
  exam: CompanyExam,
  results: readonly ApplicantResult[],
): CompanyListRow {
  const candidates = standardCandidates(exam, results);
  return {
    id: exam.id,
    title: exam.name,
    status: exam.state,
    jobRole: '',
    problemTitle: exam.problemTitle,
    problemCount: 1,
    timeLimitMinutes: exam.timeLimitMinutes,
    deadline: exam.endsOn ?? '',
    lastActivity:
      candidates
        .map((row) => row.finishedOn ?? '')
        .sort()
        .at(-1) || null,
    isProctored: exam.isProctored,
    candidates,
  };
}

interface AssessmentRowOptions {
  readonly today?: string;
  /** 동의를 철회해 기록을 지운 지원자의 ID */
  readonly withdrawn?: readonly string[];
}

export function assessmentRow(
  workspace: Workspace,
  exam: Assessment,
  { today, withdrawn }: AssessmentRowOptions = {},
): CompanyListRow {
  const latest = workspace.attempts
    .filter((row) => row.assessmentId === exam.id)
    .reduce((recent, row) => {
      const time =
        row.submittedAt ?? row.traces.at(-1)?.timestamp ?? row.startedAt;
      return time > recent ? time : recent;
    }, exam.updatedAt);
  return {
    id: exam.id,
    title: exam.title,
    status: isClosed(exam, today) ? 'closed' : exam.status,
    version: exam.version,
    jobRole: exam.jobRole,
    problemCount: exam.problems.length,
    timeLimitMinutes: exam.timeLimitMinutes,
    deadline: exam.deadline,
    lastActivity: localDay(new Date(latest)),
    isProctored: !!exam.isProctored,
    idealCandidate: exam.idealCandidate,
    step: exam.step,
    candidates: getCandidates(workspace, exam, withdrawn),
  };
}
