import {
  assessmentReport,
  type AssessmentGradeRequest,
  type AssessmentGradeResult,
  type AssessmentReport,
} from '@project-c/contracts';
import {
  workspaces as w,
  workspaceRequests as receipts,
  writtenReviews,
} from '@project-c/database';
import { and, desc, eq, like, sql } from 'drizzle-orm';
import { z } from 'zod';
import { reviewCriteria } from './assessment-grade-mcp.js';
import { examReport, planAssessment, readPaper } from './assessment-plan.js';
import { userPrompts } from './raon-feedback.js';
import type { WorkspaceEvents } from './workspace-events.js';
import {
  fail,
  hash,
  isBrowserAssessment,
  type Attempt,
} from './workspace-policy.js';
import type { WorkspaceStorage } from './workspace-storage.js';
import type { WorkspaceStore } from './workspace-store.js';

type Store = Pick<WorkspaceStore, 'db' | 'owned'>;
const receipt = z.object({ at: z.int(), report: assessmentReport });
type Receipt = z.infer<typeof receipt>;
const timeout = 75_000;

// 생성/제출의 외부 Idempotency-Key에는 슬래시가 허용되지 않는다. 서버가 확정한 제출 ID로만 키를 만든다.
function journal(
  store: Store,
  a: Attempt,
  userId: string,
  submissionId: string,
) {
  const prefix = 'sphinx-grade/v1/' + submissionId + '/';
  const digest = hash(
    JSON.stringify([a.id, a.problemVersionId, submissionId, 'sphinx-v1']),
  );
  const db = store.db;
  return {
    async last() {
      const [saved] = await db
        .select({ result: receipts.result, digest: receipts.digest })
        .from(receipts)
        .where(
          and(
            eq(receipts.userId, userId),
            eq(receipts.attemptId, a.id),
            like(receipts.key, prefix + '%'),
          ),
        )
        .orderBy(desc(receipts.key))
        .limit(1);
      if (!saved) return;
      if (saved.digest !== digest)
        fail('ASSESSMENT_INVALID', '제출 버전을 확인할 수 없어요.', 503);
      return receipt.parse(saved.result);
    },
    async write(report: AssessmentReport) {
      const key =
        prefix +
        String(report.round).padStart(10, '0') +
        '/' +
        (report.state === 'processing' ? '0' : '1');
      const result = {
        attemptId: a.id,
        submissionId,
        state: report.state,
        at: Date.now(),
        report,
      };
      const rows = await db
        .insert(receipts)
        .values({ userId, attemptId: a.id, key, digest, result })
        .onConflictDoNothing()
        .returning({ key: receipts.key });
      return rows.length === 1;
    },
  };
}

// 재접속과 탭 중복은 저장된 응답으로 처리한다. 자동 재호출 없이 사용자가 본 회차만 다시 채점한다.
export function currentReport(
  saved: Receipt | undefined,
  request: AssessmentGradeRequest,
  now: number,
): AssessmentReport | undefined {
  if (!saved) return;
  const { report, at } = saved;
  if (
    report.state === 'complete' ||
    (report.state === 'processing' && now - at < timeout)
  )
    return report;
  if (request.retry === report.round) {
    if (report.round >= 3 && now - at < 30000)
      fail('BUSY', '잠시 후 다시 시도해 주세요.', 429);
    return;
  }
  if (report.state === 'processing')
    return {
      ...report,
      state: 'partial',
      rows: report.rows.map((row) =>
        row.score === null
          ? {
              ...row,
              detail: '채점이 중단됐어요. 이 항목만 다시 시도할 수 있어요.',
            }
          : row,
      ),
    };
  return report;
}

async function publishedPaper(store: Store, a: Attempt, userId: string) {
  // 개인 응시가 시작된 버전의 비공개 파일만 조회한다. 공개 시험지 API와 AI 어시스트에는 전달하지 않는다.
  const {
    rows: [row],
  } = await store.db.execute(sql`
    select v.details->>'rastraKind' as kind, j.draft->'candidate' as candidate,
      j.draft->'verification'->'data' as data,
      (select f->>'body' from jsonb_array_elements(j.package->'files') f
        where f->>'kind'='data' and f->>'path'='grading.json') as grading,
      (select f->>'body' from jsonb_array_elements(j.package->'files') f
        where f->>'kind'='correct' and f->>'path'='correct.json') as correct,
      (select f->>'body' from jsonb_array_elements(j.package->'files') f
        where f->>'kind'='wrong' and f->>'path'='wrong.json') as wrong
    from public.workspaces w
    join public.problem_versions v on v.id=w.problem_version_id and v.problem_id=w.problem_id
    join rastra_jobs j on j.publication=v.id and v.problem_id='rastra-'||j.id::text
    where w.id=${a.id} and w.user_id=${userId} and w.state='SUBMITTED' and w.provider='assessment'
      and w.submission_id=${a.submissionId} and v.id=${a.problemVersionId}
      and v.state='PUBLISHED' and v.rights='serve' and v.details->>'origin'='rastra'
      and v.details->>'rastraKind'=j.draft->>'assessment' and j.package->>'kind'=j.draft->>'assessment'
      and j.state in ('PUBLISHED','SUPERSEDED')`);
  if (!row)
    fail('ASSESSMENT_INVALID', '시험 당시의 채점 기준을 찾지 못했어요.', 503);
  return readPaper(row);
}

export async function gradeSubmission(
  store: Store,
  storage: Pick<WorkspaceStorage, 'open'>,
  events: Pick<WorkspaceEvents, 'history'>,
  userId: string,
  id: string,
  request: AssessmentGradeRequest,
): Promise<AssessmentGradeResult> {
  const a = await store.owned(userId, id);
  if (
    !isBrowserAssessment(a) ||
    !a.problemId.startsWith('rastra-') ||
    !a.problemVersionId
  )
    fail('FORBIDDEN', 'Sphinx 웹 시험에서만 채점할 수 있어요.', 403);
  if (a.state !== 'SUBMITTED' || !a.submissionId || !a.submissionRef)
    fail('PENDING', '제출을 마친 뒤 채점할 수 있어요.');
  const log = journal(store, a, userId, a.submissionId);
  const saved = await log.last();
  const existing = currentReport(saved, request, Date.now());
  if (existing) return existing;
  if (!saved) {
    const [previous] = await store.db
      .select({ id: writtenReviews.attemptId })
      .from(writtenReviews)
      .where(eq(writtenReviews.attemptId, id))
      .limit(1);
    if (previous) return { state: 'legacy' };
    if (a.reviewSeenAt) {
      const rows = await store.db
        .update(w)
        .set({ reviewSeenAt: null })
        .where(
          and(
            eq(w.id, id),
            eq(w.userId, userId),
            eq(w.state, 'SUBMITTED'),
            eq(w.submissionId, a.submissionId),
          ),
        )
        .returning({ id: w.id });
      if (!rows.length) fail('INCOMPLETE', '종료된 응시입니다.');
    }
  }
  const paper = await publishedPaper(store, a, userId);
  const files = await Promise.all(
    paper.paths.map((path) => storage.open(a, path)),
  );
  const plan = planAssessment(paper, files);
  const prior = plan.rows.map((row) => {
    const confirmed = saved?.report.rows.find(
      (r) => r.id === row.id && r.score !== null,
    );
    return confirmed ?? row;
  });
  const round = (saved?.report.round ?? 0) + 1;
  const first = examReport(plan, prior, round, true);
  // 여러 API 인스턴스가 동시에 열어도 동일 회차의 선점에 성공한 한 곳만 RAON을 호출한다.
  const won = await log.write(first);
  if (won && first.state === 'processing') {
    const prompts = await events.history(a).then(userPrompts, () => []);
    const rows = await reviewCriteria(plan, prior, prompts);
    await log.write(examReport(plan, rows, round));
  }
  const result = await log.last();
  if (!result) fail('PENDING', '채점 기록을 다시 확인해 주세요.', 503);
  return result.report;
}
