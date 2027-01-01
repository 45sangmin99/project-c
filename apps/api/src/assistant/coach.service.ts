import { Inject, Injectable, Logger } from '@nestjs/common';
import type { Coach } from '@project-c/contracts';
import { type Database, practiceGoals } from '@project-c/database';
import { and, count, desc, eq, isNull } from 'drizzle-orm';
import { DATABASE } from '../database/database.module.js';
import { type AssistantData, getProgress } from './assistant-tools.js';
import {
  createToolChooser,
  type ModelConfig,
  readModelConfig,
} from './model-tools.js';
import { getResumeHref } from './practice-actions.js';
import {
  findWeakAxis,
  listCoachCandidates,
  planPractice,
  reviewGoal,
} from './practice-coach.js';
import type { GradedPractice, Practice } from './practice-library.js';

const TIMEOUT_MS = 15_000;
const RETRY_MS = 60_000;
/** 두 번 확인해도 이루지 못하면 목표를 바꾼다. */
const MAX_CHECKS = 2;

type Goal = typeof practiceGoals.$inferSelect;
type CoachData = Omit<AssistantData, 'posts' | 'today'>;

/** 새 평가가 나왔을 때만 모델을 불러 목표를 확인하고 정한다. */
@Injectable()
export class CoachService {
  private readonly logger = new Logger(CoachService.name);
  private readonly running = new Map<string, Promise<void>>();
  /** 실패한 회원에게 잠시 모델을 다시 부르지 않는다. */
  private readonly retryAt = new Map<string, number>();

  constructor(@Inject(DATABASE) private readonly db: Database) {}

  async coach(userId: string, data: CoachData): Promise<Coach | null> {
    const latest = data.graded.at(-1);
    if (!latest || listCoachCandidates(data).length === 0) {
      return null;
    }
    let goal = await this.findOpenGoal(userId);
    if (
      (goal?.checkedOn ?? goal?.basedOn) !== latest.attemptId &&
      (this.retryAt.get(userId) ?? 0) <= Date.now()
    ) {
      await this.update(userId, goal, latest, data);
      goal = await this.findOpenGoal(userId);
    }
    return goal ? this.show(userId, goal, data) : this.showFallback(data);
  }

  private async findOpenGoal(userId: string): Promise<Goal | undefined> {
    const [goal] = await this.db
      .select()
      .from(practiceGoals)
      .where(
        and(eq(practiceGoals.userId, userId), isNull(practiceGoals.closedAt)),
      );
    return goal;
  }

  /** 같은 회원의 요청이 겹치면 한 번만 계산한다. */
  private async update(
    userId: string,
    goal: Goal | undefined,
    latest: GradedPractice,
    data: CoachData,
  ): Promise<void> {
    const pending = this.running.get(userId);
    if (pending) {
      return pending;
    }
    const work = this.plan(userId, goal, latest, data)
      .then(() => {
        this.retryAt.delete(userId);
      })
      .catch((error: unknown) => {
        // 평가 문장이 섞일 수 있어 오류의 내용은 남기지 않는다.
        this.logger.warn(
          `연습 목표를 정하지 못했습니다: ${error instanceof Error ? error.name : '알 수 없음'}`,
        );
        this.retryAt.set(userId, Date.now() + RETRY_MS);
      })
      .finally(() => {
        this.running.delete(userId);
      });
    this.running.set(userId, work);
    return work;
  }

  private async plan(
    userId: string,
    goal: Goal | undefined,
    latest: GradedPractice,
    data: CoachData,
  ): Promise<void> {
    const model = this.readModel();
    if (!model) {
      throw new Error('모델 설정이 없습니다.');
    }
    const chooseTools = createToolChooser(
      model,
      AbortSignal.timeout(TIMEOUT_MS),
    );
    const isAchieved =
      goal !== undefined && (await reviewGoal(goal.goal, latest, chooseTools));
    // 아직 이루지 못했으면 목표를 그대로 두고 한 번 더 기회를 준다.
    const isKept =
      goal !== undefined && !isAchieved && goal.checks + 1 < MAX_CHECKS;
    const { axis } = findWeakAxis(data.graded);
    const plan = isKept ? null : await planPractice(data, axis, chooseTools);
    await this.db.transaction(async (tx) => {
      if (goal) {
        const updated = await tx
          .update(practiceGoals)
          .set({
            checkedOn: latest.attemptId,
            checks: goal.checks + 1,
            endScore: latest.grade.scores[goal.axis],
            evidence: latest.grade.summary,
            ...(!isKept && { isAchieved, closedAt: new Date() }),
          })
          .where(
            and(
              eq(practiceGoals.id, goal.id),
              eq(practiceGoals.userId, userId),
              // 다른 서버가 먼저 확인했으면 덮어쓰지 않는다.
              eq(practiceGoals.checks, goal.checks),
              isNull(practiceGoals.closedAt),
            ),
          )
          .returning({ id: practiceGoals.id });
        if (updated.length === 0) {
          return;
        }
      }
      if (plan) {
        await tx
          .insert(practiceGoals)
          .values({
            userId,
            axis,
            ...plan,
            basedOn: latest.attemptId,
            startScore: latest.grade.scores[axis],
          })
          .onConflictDoNothing();
      }
    });
  }

  private async show(
    userId: string,
    goal: Goal,
    data: CoachData,
  ): Promise<Coach> {
    const mine = eq(practiceGoals.userId, userId);
    const [[previous], [{ achieved }]] = await Promise.all([
      this.db
        .select()
        .from(practiceGoals)
        .where(and(mine, eq(practiceGoals.checkedOn, goal.basedOn)))
        .orderBy(desc(practiceGoals.createdAt))
        .limit(1),
      this.db
        .select({ achieved: count() })
        .from(practiceGoals)
        .where(and(mine, eq(practiceGoals.isAchieved, true))),
    ]);
    const checked = goal.checks > 0 ? goal : previous;
    const problemOf = (attemptId: string | null): string | undefined =>
      data.graded.find((item) => item.attemptId === attemptId)?.problemId;
    const [fallback] = listCoachCandidates(data);
    const planned = data.practices.find(({ id }) => id === goal.problemId);
    // 권한 문제를 이미 평가받았으면 다음 문제로 넘어간다.
    const isDone = data.graded
      .slice(
        data.graded.findIndex((item) => item.attemptId === goal.basedOn) + 1,
      )
      .some((item) => item.problemId === goal.problemId);
    const problem = planned && !isDone ? planned : fallback;
    const submitted = data.submitted.find(
      ({ problemId }) => problemId === problem.id,
    );
    const isWaiting =
      submitted !== undefined &&
      submitted.grade === null &&
      submitted.submittedAt > goal.createdAt;
    return {
      goal: goal.goal,
      axis: goal.axis,
      fact: findWeakAxis(data.graded).fact,
      problem: this.describeProblem(problem, data),
      action: this.getAction(problem.id, isWaiting, data),
      isWaiting,
      last:
        checked && checked.endScore !== null
          ? {
              goal: checked.goal,
              outcome: checked.isAchieved
                ? 'achieved'
                : checked.closedAt
                  ? 'changed'
                  : 'kept',
              evidence: checked.evidence,
              from: checked.startScore,
              to: checked.endScore,
              isSameProblem:
                problemOf(checked.basedOn) === problemOf(checked.checkedOn),
            }
          : null,
      achievedCount: achieved,
    };
  }

  /** 모델을 쓰지 못하면 마지막 평가의 조언을 그대로 목표로 보여 주고 저장하지 않는다. */
  private showFallback(data: CoachData): Coach | null {
    const latest = data.graded.at(-1);
    const [problem] = listCoachCandidates(data);
    if (!latest || !problem) {
      return null;
    }
    const { axis, fact } = findWeakAxis(data.graded);
    return {
      goal: latest.grade.feedback[axis],
      axis,
      fact,
      problem: this.describeProblem(problem, data),
      action: this.getAction(problem.id, false, data),
      isWaiting: false,
      last: null,
      achievedCount: 0,
    };
  }

  /** 권하는 이유는 모델이 지어내지 않게 아는 사실로만 쓴다. */
  private describeProblem(
    { id, title, client, job }: Practice,
    { practices, progress, graded }: CoachData,
  ): Coach['problem'] {
    const last = practices.find((item) => item.id === graded.at(-1)?.problemId);
    const reason =
      id === last?.id
        ? '마지막으로 평가받은 문제예요. 다시 풀면 달라진 점을 바로 견줄 수 있어요.'
        : getProgress(progress, id) !== 'not-started'
          ? '전에 풀던 문제예요.'
          : job === last?.job
            ? `아직 풀지 않은 ${job} 문제예요.`
            : '아직 풀지 않은 문제예요.';
    return { id, title, client, job, reason };
  }

  private getAction(
    problemId: string,
    isWaiting: boolean,
    { active }: CoachData,
  ): Coach['action'] {
    if (isWaiting) {
      return {
        label: '질문에 답하고 평가받기',
        href: `/problems/${problemId}/result`,
      };
    }
    return {
      label:
        active?.problemId === problemId ? '이어서 풀기' : '이 문제로 연습하기',
      href: getResumeHref(active, problemId),
    };
  }

  private readModel(): ModelConfig | null {
    try {
      return readModelConfig();
    } catch {
      this.logger.error('ASSISTANT_AI_ 설정이 올바르지 않습니다.');
      return null;
    }
  }
}
