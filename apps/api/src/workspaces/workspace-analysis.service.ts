import { readGateway } from './model-relay.js';
import { ChangeCollector } from './review-changes.js';
import { protectedPath, redactText } from '@project-c/contracts/observation';
import {
  interviewPrompt,
  judgeInterview,
  essayNote,
  essayPrompt,
  judgeEssay,
} from './essay-review.js';
import {
  judgeTurns,
  conversationReview,
  type ConversationReview,
} from './conversation-review.js';
import { promptForTurns } from './conversation-review-prompt.js';
import { officePlan, type OfficePlan } from '@project-c/contracts';
import {
  documentNotes,
  documentQuestions,
  documentCode,
  documentPrompts,
  prepareDocuments,
  officeEnabled,
  reviewDocuments,
} from './document-review.js';
import { allowRaon, checkTransfer } from './workspace-evidence.js';
import { functionalResult } from './functional-result.js';
import { attemptMaterial } from '../catalog/practice-materials.js';
import {
  officeTurns,
  pairTurns,
  coachingTurns,
  annotate,
} from './attempt-replay.js';
import { workspaces as w, writtenReviews } from '@project-c/database';
import { and, eq, gt, isNull, sql } from 'drizzle-orm';
import {
  designSubmission,
  designForm,
  replayNotes,
  type AttemptReplay,
  storedGrade,
  storedReview,
  writtenFile,
  writtenPrompt,
  type WrittenInput,
  type WrittenQuestion,
  type WrittenResult,
} from '@project-c/contracts';
import {
  bestRanks,
  showReview,
  writtenAnswer,
  reviewContext,
  evaluate,
  discuss,
} from './written-review.js';
import { chatText, usable } from './raon-feedback.js';
import { NoSuchKey } from '@aws-sdk/client-s3';
import { Injectable, Logger } from '@nestjs/common';
import {
  asksForExample,
  workspaceFeedback,
  type CoachingAnswer,
  type CoachingQuestion,
  type WorkspaceAnalysis,
} from '@project-c/contracts';
import {
  answerQuestion,
  extremes,
  feedbackInput,
  generateFeedback,
  gradeRecord,
  safeQuestion,
  type GradeRecord,
} from './raon-feedback.js';
import { WorkspaceEvents } from './workspace-events.js';
import {
  type Attempt,
  fail,
  hash,
  required,
  disconnectWindow,
} from './workspace-policy.js';
import { submitted, WorkspaceStorage } from './workspace-storage.js';
import {
  liveTrial,
  type Owner,
  ownedBy,
  WorkspaceStore,
} from './workspace-store.js';

function turnReviewEnabled() {
  return (
    !!process.env.AI_GATEWAY_URL &&
    !!readGateway()?.url.startsWith('https://') &&
    allowRaon()
  );
}
@Injectable()
export class WorkspaceAnalysisService {
  private readonly logger = new Logger(WorkspaceAnalysisService.name);
  private trace(a: Attempt, event: string, count?: number) {
    this.logger.log(
      JSON.stringify({
        event:
          (a.problemId === 'officeagent-documents'
            ? 'officeagent.'
            : 'review.') + event,
        submission: hash(a.id + ':' + a.submissionId).slice(0, 16),
        count,
      }),
    );
  }
  private readonly running = new Map<string, Promise<WorkspaceAnalysis>>();
  private readonly chatting = new Set<string>();
  private readonly calls: number[] = [];

  constructor(
    private readonly store: WorkspaceStore,
    private readonly storage: WorkspaceStorage,
    private readonly events: WorkspaceEvents,
  ) {}

  bestRanks(userId: string) {
    return bestRanks(this.store.db, userId);
  }

  async submittedForReview(owner: Owner, id: string): Promise<Attempt> {
    const a = await this.store.owned(owner, id);
    if (a.state !== 'SUBMITTED' || !a.submissionRef || !a.submissionId) {
      fail('PENDING', '제출을 마친 뒤 평가할 수 있어요.');
    }
    return a;
  }

  private async writtenAttempt(owner: Owner, id: string) {
    const a = await this.submittedForReview(owner, id);
    const [saved] = await this.store.db
      .select()
      .from(writtenReviews)
      .where(eq(writtenReviews.attemptId, id));
    if (typeof owner === 'string' && !saved && a.reviewSeenAt) {
      const [seen] = await this.store.db
        .update(w)
        .set({ reviewSeenAt: new Date() })
        .where(
          and(
            eq(w.id, a.id),
            ownedBy(owner),
            eq(w.state, 'SUBMITTED'),
            gt(w.reviewSeenAt, new Date(Date.now() - disconnectWindow)),
          ),
        )
        .returning({ id: w.id });
      if (!seen) fail('INCOMPLETE', '응시가 미완료로 종료되었습니다.');
    }
    return { a, saved };
  }
  private async withCoach<T>(id: string, run: (key: string) => Promise<T>) {
    const key = allowRaon() ? process.env.RAON_API_KEY?.trim() : undefined;
    if (!key) fail('DISABLED', '지금은 평가에 연결할 수 없어요.', 503);
    if (this.chatting.has(id))
      fail('BUSY', '진행 중인 평가를 기다려 주세요.', 429);
    this.chatting.add(id);
    try {
      this.reserve();
      return await run(key);
    } finally {
      this.chatting.delete(id);
    }
  }
  // 제출 파일을 읽는 동안 취소됐거나 호출 제한 시간(최대 48초)을 보장할 수 없으면 전송하지 않는다.
  private async checkLease(
    owner: Owner,
    id: string,
    until?: Date,
  ): Promise<void> {
    const [active] = await this.store.db
      .select({ id: w.id })
      .from(w)
      .where(
        and(
          eq(w.id, id),
          ownedBy(owner),
          eq(w.state, 'SUBMITTED'),
          liveTrial(),
          eq(w.analysisLeaseUntil, required(until)),
          gt(
            w.analysisLeaseUntil,
            sql`clock_timestamp() + interval '55 seconds'`,
          ),
        ),
      );
    if (!active) fail('UNAVAILABLE', '평가 요청이 만료되었습니다.', 503);
  }

  async written(
    owner: Owner,
    id: string,
    input?: WrittenInput,
    leaseUntil?: Date,
  ): Promise<WrittenResult> {
    const { a, saved } = await this.writtenAttempt(owner, id);
    const db = this.store.db;
    if (
      !saved &&
      a.provider === 'assessment' &&
      a.problemId.startsWith('rastra-')
    ) {
      fail('ASSESSMENT_ONLY', '이 시험은 제출한 답안으로 채점해요.');
    }
    const material = await attemptMaterial(db, a);
    if (saved) {
      const result = await showReview(db, a, storedGrade.parse(saved.report));
      const { designHash, design, office } = storedReview.parse(saved.report);
      if (result.state === 'complete' && office) result.office = office;
      if (result.state === 'complete' && design) {
        result.design = design;
      } else if (result.state === 'complete' && material && designHash) {
        const raw = await this.storage.get(
          submitted(a) + 'design-' + designHash + '.json',
          a,
        );
        if (hash(raw) !== designHash)
          fail('INPUT', '제출 기록을 확인할 수 없어요.', 503);
        result.design = designSubmission.parse(JSON.parse(raw.toString()));
      }
      return result;
    }
    const documents =
      typeof owner === 'string' &&
      a.problemId === 'officeagent-documents' &&
      material?.number === 2 &&
      officeEnabled();
    if (!input)
      return {
        state: 'written',
        materialNumber: material?.number,
        ...(documents ? { officeEnabled: true } : {}),
      };
    const path = documents ? submitted(a) + 'office-plan-v1.json' : '';
    if ('officePrepare' in input) {
      if (!documents) fail('INPUT', '과제 유형을 확인해 주세요.', 400);
      return this.withCoach(id, async () => {
        const savedPlan = await this.readObject(path);
        let plan: OfficePlan;
        if (savedPlan) {
          plan = officePlan.parse(savedPlan);
          plan.question = documentQuestions(plan.initial);
        } else {
          const { prompts, partial } = documentPrompts(
            await this.events.conversation(a),
            a.logsIncomplete,
          );
          if (partial)
            this.trace(a, 'partial_history', prompts.filter(Boolean).length);
          plan = await prepareDocuments(prompts, undefined, partial).catch(() =>
            fail(
              'FEEDBACK_UNAVAILABLE',
              '질문을 준비하지 못했어요. 다시 시도해 주세요.',
              503,
            ),
          );
        }
        const bytes = Buffer.from(JSON.stringify(plan));
        if (!savedPlan) await this.storage.put(path, bytes);
        this.trace(
          a,
          'question',
          plan.initial.filter((c) => c.evidence.some((e) => !e.source)).length,
        );
        return {
          state: 'written' as const,
          officeEnabled: true,
          officeQuestion: plan.question,
          officeToken: hash(bytes),
          materialNumber: material?.number,
        };
      }).catch((e: unknown) => {
        this.trace(a, 'question_failed');
        throw e;
      });
    }
    let plan: OfficePlan | undefined;
    if (documents) {
      const raw = await this.readObject(path);
      if (!raw || !('officeConsent' in input))
        fail('INPUT', '제출 화면을 다시 열어 질문을 확인해 주세요.', 400);
      plan = officePlan.parse(raw);
      // 이미 열어 둔 제출 화면은 당시에 받은 질문과 답변을 보존한다.
      if (hash(JSON.stringify(raw)) !== input.officeConsent) {
        plan.question = documentQuestions(plan.initial);
        if (hash(JSON.stringify(plan)) !== input.officeConsent)
          fail('INPUT', '제출 화면을 다시 열어 질문을 확인해 주세요.', 400);
      }
    } else if ('officeConsent' in input)
      fail('INPUT', '평가 방식을 다시 확인해 주세요.', 400);
    const answer = writtenAnswer(material, input);
    const design = 'design' in input ? input.design : undefined;
    const selected = 'file' in input ? input.file : undefined;
    const guest = typeof owner !== 'string';
    if (documents) this.trace(a, 'started');
    return this.withCoach(id, async (key) => {
      const { files } = await this.storage.manifest(
        required(a.submissionRef),
        a,
      );
      const candidates = files.filter(
        (f) =>
          f.size > 0 &&
          f.size <= 2097152 &&
          writtenFile.test(f.path) &&
          usable(f.path),
      );
      // 답안에서 언급한 구현 파일을 우선하고, 문서나 테스트보다 실제 소스 파일을 먼저 본다.
      const priority = (path: string) => {
        const name = path.split('/').at(-1) ?? path;
        if (documents && path.endsWith('.py') && !path.includes('test'))
          return 4;
        if (material && path === 'PROBLEM.md') return -1;
        if (selected === path || answer.includes(name)) return 3;
        if (/\.(md|txt)$|(^|[./_-])(test|tests|spec)([./_-]|$)/i.test(path))
          return 0;
        return /service|controller|handler|main|app|index/i.test(name) ? 2 : 1;
      };
      const file =
        candidates.sort(
          (x, y) => priority(y.path) - priority(x.path) || y.size - x.size,
        )[0]?.path ?? (material ? 'PROBLEM.md' : undefined);
      if (!file)
        fail('INPUT', '제출본에 평가할 수 있는 소스 파일이 없어요.', 400);
      const raw = material
        ? undefined
        : await this.readObject(submitted(a) + 'assessment.json', a);
      const official = raw === undefined ? undefined : gradeRecord.parse(raw);

      const reviewed = plan
        ? await reviewDocuments(
            a,
            files,
            this.storage,
            this.events,
            answer,
            plan,
          )
        : undefined;
      const report =
        reviewed?.grade ??
        (await (async () => {
          const context = await reviewContext(
            db,
            this.storage,
            this.events,
            a,
            {
              answer,
              file,
            },
          );
          checkTransfer(context, [file]);
          if (guest) await this.checkLease(owner, id, leaseUntil);
          return evaluate(key, context, official).catch(() =>
            fail(
              'FEEDBACK_UNAVAILABLE',
              '평가를 끝내지 못했어요. 다시 시도해 주세요.',
              503,
            ),
          );
        })());
      // 체험 답안은 외부 객체를 새로 쓰지 않고 권한 확인과 같은 트랜잭션에서 저장한다.
      const bytes =
        !guest && design ? Buffer.from(JSON.stringify(design)) : undefined;
      const designHash = bytes && hash(bytes);
      if (bytes)
        await this.storage.put(
          submitted(a) + 'design-' + designHash + '.json',
          bytes,
        );
      const form = material && designForm(material);
      const stored = form?.interview
        ? { ...report, interviewQuestion: form.questions.join('\n') }
        : report;
      await db.transaction(async (tx) => {
        const [confirmed] = await tx
          .update(w)
          .set({
            reviewSeenAt: null,
            ...(guest
              ? {
                  trialReviewedAt: sql`now()`,
                  trialExpiresAt: sql`now() + ${w.retentionHours} * interval '1 hour'`,
                  analysisInput: null,
                  analysisError: null,
                  analysisLeaseUntil: null,
                }
              : {}),
          })
          .where(
            and(
              eq(w.id, id),
              ownedBy(owner),
              eq(w.state, 'SUBMITTED'),
              guest
                ? and(
                    liveTrial(),
                    isNull(w.trialReviewedAt),
                    eq(w.analysisLeaseUntil, required(leaseUntil)),
                    gt(w.analysisLeaseUntil, sql`clock_timestamp()`),
                  )
                : undefined,
            ),
          )
          .returning({ id: w.id });
        if (!confirmed) fail('INCOMPLETE', '응시가 미완료로 종료되었습니다.');
        await tx
          .insert(writtenReviews)
          .values({
            attemptId: id,
            answer,
            file,
            report:
              guest && design
                ? { ...stored, design }
                : designHash
                  ? {
                      ...stored,
                      designHash,
                      ...(reviewed ? { office: reviewed.office } : {}),
                    }
                  : report,
          })
          .onConflictDoNothing();
      });
      if (guest) {
        const view = await showReview(db, a, report);
        return { ...view, design };
      }
      if (reviewed)
        this.trace(
          a,
          'saved',
          reviewed.office.checks.filter((c) => c.pass).length,
        );
      if (turnReviewEnabled() && typeof owner === 'string')
        void this.replayTurns(owner, id).catch(() =>
          this.trace(a, 'turns_failed'),
        );
      return this.written(owner, id);
    }).catch((e: unknown) => {
      if (documents) this.trace(a, 'failed');
      throw e;
    });
  }
  async activity(owner: Owner, id: string, after: number) {
    const { a, saved } = await this.writtenAttempt(owner, id);
    if (!saved) fail('PENDING', '평가를 마친 뒤 기록을 열 수 있어요.');
    return this.events.activity(a, after);
  }
  // 복기 코칭은 제출 당시 평가를 읽기만 한다. 같은 대화의 설명은 별도 보관한다.
  private async interviews(a: Attempt, report: unknown, answer: string) {
    const { interviewQuestion, designHash, design } =
      storedReview.parse(report);
    if (!interviewQuestion) {
      if (a.problemId !== 'opensurvey-list') return undefined;
      // 첫 배포 전 제출한 답안에는 당시의 단일 질문만 연결한다.
      return [{ question: writtenPrompt, answer }];
    }
    let data = design;
    if (designHash) {
      const bytes = await this.storage.get(
        submitted(a) + 'design-' + designHash + '.json',
        a,
      );
      if (hash(bytes) !== designHash)
        fail('INTEGRITY', '제출 기록을 확인할 수 없어요.', 503);
      data = designSubmission.parse(JSON.parse(bytes.toString()));
    }
    const questions = interviewQuestion.split('\n');
    if (
      !data ||
      questions.length !== data.answers.length ||
      data.answers.map((text, i) => i + 1 + '. ' + text).join('\n\n') !== answer
    )
      fail('INTEGRITY', '제출 답안과 질문을 확인할 수 없어요.', 503);
    return questions.map((question, i) => ({
      question,
      answer: data.answers[i],
    }));
  }
  private async interviewCode(a: Attempt, file: string) {
    const { files } = await this.storage.manifest(required(a.submissionRef), a);
    const sources = files
      .filter(
        (f) =>
          f.size > 0 &&
          writtenFile.test(f.path) &&
          !/\.(md|txt|ipynb)$/i.test(f.path) &&
          !protectedPath(f.path) &&
          !/(^|\/)(node_modules|venv|build|target|dist|vendor|\.venv|\.sphinx)\//.test(
            f.path,
          ),
      )
      .sort((x, y) => {
        const priority = (path: string) =>
          path === file
            ? 0
            : /test/i.test(path)
              ? 3
              : /survey|service|controller/i.test(path)
                ? 1
                : 2;
        return priority(x.path) - priority(y.path);
      });
    const rows: { text: string; source: string }[] = [];
    let remaining = 100000;
    for (const f of sources.slice(0, 50)) {
      if (f.size > remaining) continue;
      remaining -= f.size;
      const text = redactText((await this.storage.open(a, f.path)).text);
      if (!text) continue;
      text.split('\n').forEach((line, i) => {
        if (line.trim())
          rows.push({
            source: f.path + ':' + (i + 1),
            text: f.path + ':' + line,
          });
      });
    }
    checkTransfer(rows.map((r) => r.text));
    return rows;
  }
  private readonly verdictJobs = new Map<
    string,
    ConversationReview & {
      done: boolean;
      answers?: Record<number, Awaited<ReturnType<typeof judgeInterview>>>;
      essay?: Awaited<ReturnType<typeof judgeEssay>>;
    }
  >();
  async replayTurns(userId: string, id: string) {
    const { a, saved } = await this.writtenAttempt(userId, id);
    const office = saved && storedReview.parse(saved.report).office;
    if (
      !saved ||
      !turnReviewEnabled() ||
      (office && office.submissionId !== a.submissionId)
    )
      fail('INPUT', '복기할 제출 내역을 확인해 주세요.', 400);
    const root = submitted(a);
    const running = this.verdictJobs.get(root);
    if (running) return running;
    const collector = new ChangeCollector();
    const { lines } = await this.events.conversation(
      a,
      false,
      40,
      undefined,
      collector,
    );
    const { turns } = officeTurns(lines);
    const changes = lines
      .filter((line) => line.role === 'user' || line.role === 'me')
      .map((line) =>
        line.role === 'me' ? undefined : collector.forRequest(line.requestId),
      );
    const key =
      root +
      'turns-sol-v7-' +
      hash(JSON.stringify([promptForTurns(turns), turns, changes])) +
      '.json';
    const items = await this.interviews(a, saved.report, saved.answer);
    const answer = saved.answer;
    const essayKey =
      root +
      'essay-' +
      hash(JSON.stringify([essayPrompt, office, answer])) +
      '.json';
    const [cached, written] = await Promise.all([
      this.readObject(key),
      office ? this.readObject(essayKey) : undefined,
    ]);
    const cases = await Promise.all(
      (items ?? []).map(async (item, index) => {
        const path =
          root +
          'interview-' +
          hash(JSON.stringify([interviewPrompt, index, item])) +
          '.json';
        const note = await this.readObject(path);
        return {
          item,
          index,
          path,
          note: note ? essayNote.parse(note) : undefined,
        };
      }),
    );
    const missing = cases.filter((c) => !c.note);
    const concurrent = this.verdictJobs.get(root);
    if (concurrent) return concurrent;
    const state: ConversationReview & {
      done: boolean;
      answers?: Record<number, Awaited<ReturnType<typeof judgeInterview>>>;
      essay?: Awaited<ReturnType<typeof judgeEssay>>;
    } = {
      ...(cached ? conversationReview.parse(cached) : { notes: [] }),
      ...(written ? { essay: essayNote.parse(written) } : {}),
      ...(items
        ? {
            answers: Object.fromEntries(
              cases.filter((c) => c.note).map((c) => [c.index, c.note!]),
            ),
          }
        : {}),
      done: Boolean(
        (!office || written) && !missing.length && (cached || !turns.length),
      ),
    };
    if (state.done) return state;
    this.verdictJobs.set(root, state);
    const jobs = [];
    if (!cached && turns.length)
      jobs.push(
        this.withCoach(id + ':turns', async () => {
          const result = await judgeTurns(turns, undefined, changes);
          await this.storage.put(key, Buffer.from(JSON.stringify(result)));
          Object.assign(state, result);
          this.trace(
            a,
            result.notes.length === turns.length
              ? 'sol_complete'
              : 'sol_partial',
            result.notes.length,
          );
        }).catch(() => this.trace(a, 'sol_failed')),
      );
    if (missing.length && officeEnabled()) {
      const code = this.interviewCode(a, saved.file);
      const worker = async () => {
        const lines = await code;
        while (missing.length) {
          const entry = missing.shift();
          if (!entry) break;
          const { item, index, path } = entry;
          await this.withCoach(id + ':answer:' + index, async () => {
            const result = await judgeInterview(item, lines);
            await this.storage.put(path, Buffer.from(JSON.stringify(result)));
            state.answers![index] = result;
            this.trace(a, 'answer_complete', index + 1);
          }).catch(() => this.trace(a, 'answer_failed', index + 1));
        }
      };
      jobs.push(worker(), worker());
    }
    if (office && !written && officeEnabled())
      jobs.push(
        this.withCoach(id + ':essay', async () => {
          const { files } = await this.storage.manifest(
            required(a.submissionRef),
            a,
          );
          const code = await documentCode(a, files, this.storage);
          const result = await judgeEssay(office, answer, code);
          await this.storage.put(essayKey, Buffer.from(JSON.stringify(result)));
          state.essay = result;
          this.trace(a, 'essay_complete');
        }).catch(() => this.trace(a, 'essay_failed')),
      );
    void Promise.allSettled(jobs).then(() => {
      state.done = true;
      setTimeout(() => this.verdictJobs.delete(root), 30000).unref();
    });
    return state;
  }
  async replay(
    owner: Owner,
    id: string,
    generate = false,
  ): Promise<AttemptReplay> {
    const { a, saved } = await this.writtenAttempt(owner, id);
    if (!saved) fail('PENDING', '평가를 마친 뒤 리뷰를 열 수 있어요.');
    const grade = storedGrade.parse(saved.report);
    const material = await attemptMaterial(this.store.db, a);
    const history = await this.events.conversation(a);
    const { office, interviewQuestion } = storedReview.parse(saved.report);
    const form = material && designForm(material);
    const turnReview = typeof owner === 'string' && turnReviewEnabled();
    const interviews = await this.interviews(a, saved.report, saved.answer);
    const { turns, partial } =
      office || turnReview
        ? officeTurns(history.lines)
        : pairTurns(history.lines);
    if (office && office.submissionId !== a.submissionId)
      fail('INTEGRITY', '제출 사본이 일치하지 않아요.', 503);
    const input =
      office ||
      turnReview ||
      typeof owner !== 'string' ||
      a.provider === 'antigravity' ||
      a.provider === 'codex' ||
      a.provider === 'claude' ||
      a.provider === 'pi'
        ? []
        : coachingTurns(turns);
    const cacheKey =
      submitted(a) +
      'replay-v4-' +
      hash(JSON.stringify([grade, input])) +
      '.json';
    const cached = input.length ? await this.readObject(cacheKey) : undefined;
    let notes = office
      ? documentNotes(office, turns)
      : cached
        ? replayNotes.parse(cached).notes
        : [];
    if (generate && !cached && input.length) {
      notes = await this.withCoach(id, async (key) => {
        checkTransfer(input);
        const result = await annotate(key, input, grade);
        await this.storage.put(
          cacheKey,
          Buffer.from(JSON.stringify({ notes: result })),
        );
        return result;
      });
    }
    if (office) this.trace(a, 'replay', notes.length);
    return {
      turns,
      turnReview,
      interviews,
      partial: !!a.logsIncomplete || partial || history.partial,
      notes,
      grade,
      problemId: a.problemId,
      file: saved.file,
      answer: saved.answer,
      ...(office ? { office } : {}),
      question:
        office?.plan.question ??
        interviewQuestion ??
        (form?.interview ? writtenPrompt : form?.questions.join('\n')),
      provider: a.provider,
      model: a.model,
    };
  }
  async writtenChat(
    owner: Owner,
    id: string,
    raw: WrittenQuestion,
    leaseUntil?: Date,
  ) {
    const { a, saved } = await this.writtenAttempt(owner, id);
    if (!saved) fail('PENDING', '서술형 평가를 마친 뒤 질문해 주세요.');
    const question = chatText(raw.question);
    if (!question) fail('INPUT', '민감한 내용을 제외하고 질문해 주세요.', 400);
    const priorQuestion = raw.previous && chatText(raw.previous.question);
    const priorReply = raw.previous && chatText(raw.previous.reply);
    const input: WrittenQuestion = {
      explore: raw.explore,
      question,
      ...(priorQuestion && priorReply
        ? { previous: { question: priorQuestion, reply: priorReply } }
        : {}),
    };
    return this.withCoach(id, async (key) => {
      const context = await reviewContext(
        this.store.db,
        this.storage,
        this.events,
        a,
        { answer: saved.answer, file: saved.file },
      );
      checkTransfer([input, context]);
      if (typeof owner !== 'string')
        await this.checkLease(owner, id, leaseUntil);
      return discuss(
        key,
        context,
        storedGrade.parse(saved.report),
        input,
        this.store.db,
        a,
      ).catch(() =>
        fail(
          'FEEDBACK_UNAVAILABLE',
          '답변을 받지 못했어요. 다시 시도해 주세요.',
          503,
        ),
      );
    });
  }

  private async submission(userId: string, id: string) {
    const attempt = await this.store.owned(userId, id);
    if (
      attempt.state !== 'SUBMITTED' ||
      !attempt.submissionRef ||
      !attempt.submissionId
    )
      fail('PENDING', '제출이 확정된 뒤 분석을 볼 수 있습니다.');
    const root = submitted(attempt);
    const raw = await this.readObject(root + 'assessment.json', attempt);
    return {
      attempt,
      root,
      grade: raw === undefined ? null : gradeRecord.parse(raw),
    };
  }

  private reserve() {
    const now = Date.now();
    while (this.calls.length && this.calls[0] <= now - 60000)
      this.calls.shift();
    if (this.calls.length >= 20 || this.running.size + this.chatting.size > 4)
      fail('BUSY', '분석 요청이 많습니다. 잠시 후 다시 시도해 주세요.', 429);
    this.calls.push(now);
  }

  async ask(
    userId: string,
    id: string,
    raw: CoachingQuestion,
  ): Promise<CoachingAnswer> {
    const { attempt, grade } = await this.submission(userId, id);
    if (!grade) fail('PENDING', '채점이 끝나면 질문할 수 있어요.');
    const input = {
      ...raw,
      question: chatText(raw.question) ?? '',
      previous: raw.previous
        ? (chatText(raw.previous) ?? undefined)
        : undefined,
    };
    if (!safeQuestion(input))
      fail('INPUT', '개인정보, 인증 정보나 링크를 지우고 질문해 주세요.', 400);
    const key = allowRaon() ? process.env.RAON_API_KEY?.trim() : undefined;
    if (!key || /\s/.test(key))
      fail('DISABLED', '지금은 RAON을 사용할 수 없어요.', 503);
    if (this.chatting.has(id)) fail('BUSY', '앞선 답변을 기다려 주세요.', 429);
    this.chatting.add(id);
    try {
      this.reserve();
      const history =
        asksForExample(input.question) ||
        grade.evidence[input.skill] ||
        ['이해도', '결과물'].includes(input.skill)
          ? []
          : await this.events.history(attempt);
      return await answerQuestion(
        key,
        grade,
        history,
        input,
        attempt.problemId,
      ).catch(() =>
        fail(
          'FEEDBACK_UNAVAILABLE',
          '답변을 받지 못했어요. 다시 시도해 주세요.',
          503,
        ),
      );
    } finally {
      this.chatting.delete(id);
    }
  }

  async read(
    userId: string,
    id: string,
    generate: boolean,
  ): Promise<WorkspaceAnalysis> {
    // 응시와 제출 ID는 DB에서 가져온다. 사용자가 만든 파일은 objects/ 아래에만 저장된다.
    const { attempt, root, grade } = await this.submission(userId, id);
    if (!grade) {
      if (attempt.problemId === 'musinsa') {
        const receipt = await this.readObject(
          root + 'grading/functional-v1.json',
          attempt,
        );
        if (receipt !== undefined) {
          return functionalResult(receipt, attempt);
        }
      }
      return { state: 'pending' };
    }
    const { scores } = grade;
    const targets = extremes(scores);
    if (scores[targets.strength] === scores[targets.improvement])
      return { state: 'balanced', scores };

    // 재채점으로 점수나 평가 근거가 바뀌면 기존 설명을 섞지 않는다.
    const cacheKey =
      root + 'feedback-v2-' + hash(JSON.stringify(grade)) + '.json';
    const pending = this.running.get(cacheKey);
    if (generate && pending) return pending;
    const work = this.resolve(attempt, grade, cacheKey, generate);
    if (!generate) return work;
    this.running.set(cacheKey, work);
    try {
      return await work;
    } finally {
      this.running.delete(cacheKey);
    }
  }

  private async readObject(key: string, source?: Attempt): Promise<unknown> {
    try {
      return JSON.parse((await this.storage.get(key, source)).toString('utf8'));
    } catch (error) {
      if (error instanceof NoSuchKey) return undefined;
      throw error;
    }
  }

  private async resolve(
    attempt: Attempt,
    grade: GradeRecord,
    cacheKey: string,
    generate: boolean,
  ): Promise<WorkspaceAnalysis> {
    const { scores } = grade;
    const view = { scores };
    const cached = await this.readObject(cacheKey);
    if (cached !== undefined)
      return {
        state: 'complete',
        scores,
        feedback: workspaceFeedback.parse(cached),
      };
    const key = allowRaon() ? process.env.RAON_API_KEY?.trim() : undefined;
    if (!key || /\s/.test(key)) return { state: 'disabled', ...view };
    // 단순 화면 조회나 새로고침만으로는 외부에 프롬프트를 보내지 않는다.
    if (!generate) return { state: 'available', ...view };

    this.reserve();
    const input = feedbackInput(grade, await this.events.history(attempt));
    if (!input) return { state: 'insufficient', ...view };
    try {
      const feedback = await generateFeedback(key, input);
      await this.storage.put(cacheKey, Buffer.from(JSON.stringify(feedback)));
      return { state: 'complete', ...view, feedback };
    } catch {
      // 모델의 오류 본문이나 프롬프트를 브라우저와 로그에 노출하지 않는다.
      fail(
        'FEEDBACK_UNAVAILABLE',
        '피드백을 만들지 못했습니다. 다시 시도해 주세요.',
        503,
      );
    }
  }
}
