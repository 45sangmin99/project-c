import { pairTurns, coachingTurns, annotate } from './attempt-replay.js';
import { writtenReviews } from '@project-c/database';
import { eq } from 'drizzle-orm';
import {
  replayNotes,
  type AttemptReplay,
  writtenGrade,
  writtenFile,
  type WrittenInput,
  type WrittenQuestion,
  type WrittenResult,
} from '@project-c/contracts';
import {
  bestRanks,
  showReview,
  reviewContext,
  evaluate,
  discuss,
} from './written-review.js';
import { usable } from './raon-feedback.js';
import { randomUUID } from 'node:crypto';
import { NoSuchKey } from '@aws-sdk/client-s3';
import { Injectable } from '@nestjs/common';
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
import { type Attempt, fail, hash, required } from './workspace-policy.js';
import { submitted, WorkspaceStorage } from './workspace-storage.js';
import { WorkspaceStore } from './workspace-store.js';

function demoEnabled() {
  // 현재 dev 배포에서만 기본으로 켜고, api.env에서 명시한 값이 있으면 우선한다.
  return process.env.DEMO_MODE === undefined
    ? process.env.WEB_ORIGIN === 'http://web-test:3000'
    : process.env.DEMO_MODE === 'true';
}

function sampleGrade(root: string, demoId: string): GradeRecord {
  // 화면마다 발급한 ID로 분석과 채팅에서 같은 임시 점수를 재현한다.
  const bytes = Buffer.from(hash(root + demoId), 'hex');
  const skills = ['설계', '검증', '리소스 활용', '소통'];
  const high = skills.splice(bytes[0] % skills.length, 1)[0];
  const low = skills.splice(bytes[1] % skills.length, 1)[0];
  // 역질문과 산출물에 대한 평가 근거가 없으므로 양 극단은 프롬프트로 설명할 수 있는 역량만 쓴다.
  const middle = [...skills, '이해도', '결과물']
    .map((skill, i) => ({
      skill,
      order: bytes[2 + i],
    }))
    .sort((a, b) => a.order - b.order);
  return gradeRecord.parse({
    scores: {
      [high]: 90 + (bytes[6] % 10),
      [low]: 45 + (bytes[7] % 12),
      ...Object.fromEntries(
        middle.map(({ skill }, i) => [skill, 58 + 8 * i + (bytes[8 + i] % 8)]),
      ),
    },
  });
}

@Injectable()
export class WorkspaceAnalysisService {
  private readonly running = new Map<string, Promise<WorkspaceAnalysis>>();
  private readonly chatting = new Set<string>();
  private readonly calls: number[] = [];

  constructor(
    private readonly store: WorkspaceStore,
    private readonly storage: WorkspaceStorage,
    private readonly events: WorkspaceEvents,
  ) {}

  bestRanks(userId: string) {
    return bestRanks(this.store.db, userId, demoEnabled());
  }

  private async writtenAttempt(userId: string, id: string) {
    const a = await this.store.owned(userId, id);
    if (a.state !== 'SUBMITTED' || !a.submissionRef || !a.submissionId)
      fail('PENDING', '제출을 마친 뒤 평가할 수 있어요.');
    const [saved] = await this.store.db
      .select()
      .from(writtenReviews)
      .where(eq(writtenReviews.attemptId, id));
    return { a, saved };
  }
  private async withCoach<T>(id: string, run: (key: string) => Promise<T>) {
    const key = process.env.RAON_API_KEY?.trim();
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
  async written(
    userId: string,
    id: string,
    input?: WrittenInput,
  ): Promise<WrittenResult> {
    const { a, saved } = await this.writtenAttempt(userId, id);
    const db = this.store.db;
    if (saved)
      return showReview(db, a, writtenGrade.parse(saved.report), demoEnabled());
    if (!input) return { state: 'written' };
    if (!usable(input.answer))
      fail('INPUT', '개인정보, 인증 정보나 링크를 지우고 제출해 주세요.', 400);
    return this.withCoach(id, async (key) => {
      const { files } = await this.storage.manifest(required(a.submissionRef));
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
        if (input.file === path || input.answer.includes(name)) return 3;
        if (/\.(md|txt)$|(^|[./_-])(test|tests|spec)([./_-]|$)/i.test(path))
          return 0;
        return /service|controller|handler|main|app|index/i.test(name) ? 2 : 1;
      };
      const file = candidates.sort(
        (x, y) => priority(y.path) - priority(x.path) || y.size - x.size,
      )[0]?.path;
      if (!file)
        fail('INPUT', '제출본에 평가할 수 있는 소스 파일이 없어요.', 400);
      const raw = await this.readObject(submitted(a) + 'assessment.json');
      const official = raw === undefined ? undefined : gradeRecord.parse(raw);

      const context = await reviewContext(db, this.storage, this.events, a, {
        ...input,
        file,
      });
      const report = await evaluate(key, context, official).catch(() =>
        fail(
          'FEEDBACK_UNAVAILABLE',
          '평가를 끝내지 못했어요. 다시 시도해 주세요.',
          503,
        ),
      );
      await db
        .insert(writtenReviews)
        .values({ attemptId: id, answer: input.answer, file, report })
        .onConflictDoNothing();
      return this.written(userId, id);
    });
  }
  async replay(
    userId: string,
    id: string,
    generate = false,
  ): Promise<AttemptReplay> {
    const { a, saved } = await this.writtenAttempt(userId, id);
    if (!saved) fail('PENDING', '평가를 마친 뒤 리뷰를 열 수 있어요.');
    const grade = writtenGrade.parse(saved.report);
    const history = await this.events.conversation(a);
    const { turns, partial } = pairTurns(history.lines);
    const input = coachingTurns(turns);
    const cacheKey =
      submitted(a) +
      'replay-v1-' +
      hash(JSON.stringify([grade, input])) +
      '.json';
    const cached = input.length ? await this.readObject(cacheKey) : undefined;
    let notes = cached ? replayNotes.parse(cached).notes : [];
    if (generate && !cached && input.length) {
      notes = await this.withCoach(id, async (key) => {
        const result = await annotate(key, input, grade);
        await this.storage.put(
          cacheKey,
          Buffer.from(JSON.stringify({ notes: result })),
        );
        return result;
      });
    }
    return {
      turns,
      partial: !!a.logsIncomplete || partial || history.partial,
      notes,
      grade,
      problemId: a.problemId,
      file: saved.file,
      answer: saved.answer,
      provider: a.provider,
      model: a.model,
    };
  }
  async writtenChat(userId: string, id: string, input: WrittenQuestion) {
    const { a, saved } = await this.writtenAttempt(userId, id);
    if (!saved) fail('PENDING', '서술형 평가를 마친 뒤 질문해 주세요.');
    if (
      !usable(input.question) ||
      (input.previous &&
        (!usable(input.previous.question) || !usable(input.previous.reply)))
    )
      fail('INPUT', '개인정보, 인증 정보나 링크를 지우고 질문해 주세요.', 400);
    return this.withCoach(id, async (key) => {
      const context = await reviewContext(
        this.store.db,
        this.storage,
        this.events,
        a,
        { answer: saved.answer, file: saved.file },
      );
      return discuss(
        key,
        context,
        writtenGrade.parse(saved.report),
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

  private async submission(
    userId: string,
    id: string,
    requestedDemoId?: string,
  ) {
    const attempt = await this.store.owned(userId, id);
    if (
      attempt.state !== 'SUBMITTED' ||
      !attempt.submissionRef ||
      !attempt.submissionId
    )
      fail('PENDING', '제출이 확정된 뒤 분석을 볼 수 있습니다.');
    const root = submitted(attempt);
    const raw = await this.readObject(root + 'assessment.json');
    if (raw === undefined && demoEnabled()) {
      const demoId = requestedDemoId ?? randomUUID();
      return { attempt, root, grade: sampleGrade(root, demoId), demoId };
    }
    return {
      attempt,
      root,
      demoId: undefined,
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
    input: CoachingQuestion,
    requestedDemoId?: string,
  ): Promise<CoachingAnswer> {
    const { attempt, grade, demoId } = await this.submission(
      userId,
      id,
      requestedDemoId,
    );
    if (requestedDemoId !== demoId)
      fail('STALE', '점수가 바뀌었어요. 새로고침 후 다시 질문해 주세요.', 409);
    if (!grade) fail('PENDING', '채점이 끝나면 질문할 수 있어요.');
    if (!safeQuestion(input))
      fail('INPUT', '개인정보, 인증 정보나 링크를 지우고 질문해 주세요.', 400);
    const key = process.env.RAON_API_KEY?.trim();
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
        Boolean(demoId),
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
    requestedDemoId?: string,
  ): Promise<WorkspaceAnalysis> {
    // 응시와 제출 ID는 DB에서 가져온다. 사용자가 만든 파일은 objects/ 아래에만 저장된다.
    const { attempt, root, grade, demoId } = await this.submission(
      userId,
      id,
      requestedDemoId,
    );
    if (!grade) return { state: 'pending' };
    const { scores } = grade;
    const targets = extremes(scores);
    if (scores[targets.strength] === scores[targets.improvement])
      return { state: 'balanced', scores };

    // 재채점으로 점수나 평가 근거가 바뀌면 기존 설명을 섞지 않는다.
    const cacheKey = demoId
      ? root + 'demo-' + demoId
      : root + 'feedback-v2-' + hash(JSON.stringify(grade)) + '.json';
    //  화면을 보는 사이 채점 결과가 도착하면 실제 점수부터 보여 준다.
    if (requestedDemoId !== demoId) generate = false;
    const pending = this.running.get(cacheKey);
    if (generate && pending) return pending;
    const work = this.resolve(attempt, grade, cacheKey, generate, demoId);
    if (!generate) return work;
    this.running.set(cacheKey, work);
    try {
      return await work;
    } finally {
      this.running.delete(cacheKey);
    }
  }

  private async readObject(key: string): Promise<unknown> {
    try {
      return JSON.parse((await this.storage.get(key)).toString('utf8'));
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
    demoId?: string,
  ): Promise<WorkspaceAnalysis> {
    const { scores } = grade;
    const view = demoId ? { scores, demoId } : { scores };
    const cached = demoId ? undefined : await this.readObject(cacheKey);
    if (cached !== undefined)
      return {
        state: 'complete',
        scores,
        feedback: workspaceFeedback.parse(cached),
      };
    const key = process.env.RAON_API_KEY?.trim();
    if (!key || /\s/.test(key)) return { state: 'disabled', ...view };
    // 단순 화면 조회나 새로고침만으로는 외부에 프롬프트를 보내지 않는다.
    if (!generate) return { state: 'available', ...view };

    this.reserve();
    const input = feedbackInput(grade, await this.events.history(attempt));
    if (!input) return { state: 'insufficient', ...view };
    try {
      const feedback = await generateFeedback(key, input, Boolean(demoId));
      if (!demoId)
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
