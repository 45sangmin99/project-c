import { Inject, Injectable } from '@nestjs/common';
import {
  type PracticeProgress,
  type PracticeActivity,
  type WrittenGrade,
  storedGrade,
} from '@project-c/contracts';
import {
  isListedPractice,
  type PracticeReview,
  practiceReviews,
} from '@project-c/contracts/practice-review';
import {
  type Database,
  DEFAULT_PROBLEM_TRAITS,
  listPracticeStates,
  type ProblemTraits,
  readProblemTraits,
  workspaces,
  writtenReviews,
} from '@project-c/database';
import { and, asc, eq, notInArray } from 'drizzle-orm';
import { z } from 'zod';
import {
  listPublished,
  type PublishedList,
  readPublishedTexts,
} from '../catalog/published-problems.js';
import { DATABASE } from '../database/database.module.js';

const LOCAL_PROBLEM_BASE_URL = 'http://127.0.0.1:3000/problems/';
const FILE_TIMEOUT_MS = 10_000;
const FILE_CACHE_MS = 5 * 60_000;

export interface Practice {
  readonly id: string;
  readonly title: string;
  readonly client: string;
  readonly job: string;
  readonly request: string;
  readonly audience: string;
  readonly keywords: readonly string[];
  readonly timeLimitMinutes: number | null;
  /** 공개된 지문 */
  readonly text: string;
  /** 조건으로 찾을 때 쓰는 태그. 아직 적지 않은 문제는 없다. */
  readonly traits?: ProblemTraits;
  /** 사이트에서 바로 연습할 수 있으면 그 설정, 아니면 null이다. */
  readonly workspace: {
    readonly versionId: string | null;
    readonly minutes: number;
  } | null;
}

export type ProgressById = Readonly<Record<string, PracticeProgress>>;

/** 작업 공간에서 마지막으로 제출한 연습 */
export interface SubmittedPractice {
  readonly problemId: string;
  readonly submittedAt: Date;
  /** 서술형 질문에 답하기 전이면 null이다. */
  readonly grade: WrittenGrade | null;
}

/** 평가까지 받은 제출 */
export interface GradedPractice {
  readonly attemptId: string;
  readonly problemId: string;
  readonly grade: WrittenGrade;
}

/** 한 회원의 풀이 기록 */
export interface PracticeHistory {
  readonly progress: ProgressById;
  /** 끝나지 않은 연습. 한 사람이 한 번에 하나만 풀 수 있다. */
  readonly active: {
    readonly attemptId: string;
    readonly problemId: string;
  } | null;
  /** 문제마다 하나씩, 최근에 제출한 것이 앞에 온다. */
  readonly submitted: readonly SubmittedPractice[];
  /** 평가받은 제출 전부. 최근에 제출한 것이 뒤에 온다. */
  readonly graded: readonly GradedPractice[];
}

const workspaceProblemsSchema = z.record(
  z.string(),
  z.object({ durationSeconds: z.int().positive() }),
);

/** 웹의 usesWorkspace와 같은 설정을 읽는다. */
function readWorkspaceProblems(): z.infer<typeof workspaceProblemsSchema> {
  return process.env.WORKSPACES_ENABLED === 'true'
    ? workspaceProblemsSchema.parse(
        JSON.parse(process.env.WORKSPACE_PROBLEMS ?? '{}'),
      )
    : {};
}

const manifestSchema = z.object({
  title: z.string(),
  client: z.string(),
  job: z.string(),
  request: z.string(),
  keywords: z.array(z.string()).default([]),
  timeLimitMinutes: z.int().positive().nullish(),
  originalMarkdown: z.boolean().optional(),
  sourceUrl: z.string().nullable(),
  sections: z.array(
    z.object({ title: z.string(), items: z.array(z.string()) }),
  ),
});

async function readProblemFile(path: string): Promise<unknown> {
  const base = process.env.PROBLEM_BASE_URL || LOCAL_PROBLEM_BASE_URL;
  const response = await fetch(
    new URL(path, base.endsWith('/') ? base : `${base}/`),
    { signal: AbortSignal.timeout(FILE_TIMEOUT_MS) },
  );
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error(`문제 파일을 읽지 못했습니다. ${path} ${response.status}`);
  }
  return response.json();
}

async function readFilePractice(
  id: string,
  review: PracticeReview,
): Promise<Practice | null> {
  const manifest = manifestSchema.parse(
    await readProblemFile(`${id}/manifest.json`),
  );
  if (!isListedPractice(review, manifest)) {
    return null;
  }
  const { title, client, job, request, keywords, sections } = manifest;
  return {
    id,
    title,
    client,
    job,
    request,
    audience: review.audience,
    keywords,
    timeLimitMinutes: manifest.timeLimitMinutes ?? null,
    text: sections
      .map((section) => `${section.title}\n${section.items.join('\n')}`)
      .join('\n\n'),
    // 설정이 바뀔 수 있어 목록을 돌려줄 때 채운다.
    workspace: null,
  };
}

/** 웹의 문제 목록과 같은 규칙으로 공개된 문제만 읽는다. */
@Injectable()
export class PracticeLibrary {
  private files: {
    readonly expiresAt: number;
    readonly practices: Promise<readonly Practice[]>;
  } | null = null;

  constructor(@Inject(DATABASE) private readonly db: Database) {}

  async list(): Promise<readonly Practice[]> {
    // 웹도 이 설정이 꺼져 있으면 DB의 문제를 보여 주지 않는다.
    const isPublished = process.env.PROBLEM_CATALOG_ENABLED === 'true';
    const [{ problems, migrated }, texts, saved]: [
      PublishedList,
      ReadonlyMap<string, string>,
      ReadonlyMap<string, ProblemTraits>,
    ] = isPublished
      ? await Promise.all([
          listPublished(this.db),
          readPublishedTexts(this.db),
          readProblemTraits(this.db),
        ])
      : [{ problems: [], migrated: [] }, new Map(), new Map()];
    const findTraits = (id: string): ProblemTraits | undefined =>
      saved.get(id) ?? DEFAULT_PROBLEM_TRAITS.get(id);
    const hidden = new Set([...migrated, ...problems.map(({ id }) => id)]);
    // 파일을 읽지 못하면 있는 문제를 없다고 답하게 되므로 오류를 그대로 올린다.
    const files = [...practiceReviews.keys()].every((id) => hidden.has(id))
      ? []
      : await this.listFiles();
    const settings = readWorkspaceProblems();
    return [
      ...files
        .filter(({ id }) => !hidden.has(id))
        .map((practice): Practice => ({
          ...practice,
          traits: findTraits(practice.id),
          workspace: Object.hasOwn(settings, practice.id)
            ? {
                versionId: null,
                minutes: Math.round(settings[practice.id].durationSeconds / 60),
              }
            : null,
        })),
      ...problems.map((problem) => ({
        id: problem.id,
        title: problem.title,
        client: problem.client,
        job: problem.job,
        request: problem.request,
        audience: problem.audience,
        keywords: problem.keywords,
        timeLimitMinutes: problem.timeLimitMinutes,
        text: texts.get(problem.id) ?? '',
        traits: findTraits(problem.id),
        workspace: problem.workspace
          ? {
              versionId: problem.versionId,
              minutes: problem.timeLimitMinutes,
            }
          : null,
      })),
    ];
  }

  async readActivity(userId: string): Promise<PracticeActivity> {
    const attempts = await this.listAttempts(userId);
    const seoul = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' });
    return attempts
      .filter((attempt) => attempt.state === 'SUBMITTED')
      .map(({ problemId, endedAt, createdAt, report }) => ({
        problemId,
        time: endedAt ?? createdAt,
        scores: storedGrade.safeParse(report).data?.scores,
      }))
      .sort((a, b) => b.time.getTime() - a.time.getTime())
      .map(({ problemId, time, scores }) => ({
        problemId,
        submitted: seoul.format(time),
        scores,
      }));
  }

  /** 웹 화면의 풀이 기록과 작업 공간의 연습을 합친다. */
  async readHistory(userId: string): Promise<PracticeHistory> {
    const [snapshots, attempts] = await Promise.all([
      listPracticeStates(this.db, userId),
      this.listAttempts(userId),
    ]);
    const active = attempts.find(({ endedAt }) => endedAt === null);
    // 같은 문제를 여러 번 제출했으면 마지막 것이 남는다.
    const latest = new Map<string, SubmittedPractice>();
    const graded: GradedPractice[] = [];
    for (const attempt of attempts) {
      if (attempt.state !== 'SUBMITTED') {
        continue;
      }
      const { id: attemptId, problemId, createdAt, endedAt, report } = attempt;
      const grade = storedGrade.safeParse(report).data ?? null;
      latest.set(problemId, {
        problemId,
        submittedAt: endedAt ?? createdAt,
        grade,
      });
      if (grade) {
        graded.push({ attemptId, problemId, grade });
      }
    }
    return {
      progress: {
        ...snapshots,
        ...Object.fromEntries(
          attempts.map(({ problemId, state }) => [
            problemId,
            state === 'SUBMITTED' ? 'submitted' : 'in-progress',
          ]),
        ),
      },
      active: active
        ? { attemptId: active.id, problemId: active.problemId }
        : null,
      submitted: [...latest.values()].toSorted(
        (a, b) => b.submittedAt.getTime() - a.submittedAt.getTime(),
      ),
      graded,
    };
  }

  private async listAttempts(userId: string): Promise<
    readonly {
      readonly id: string;
      readonly problemId: string;
      readonly state: string;
      readonly createdAt: Date;
      readonly endedAt: Date | null;
      readonly report: unknown;
    }[]
  > {
    // 가상 환경을 켜지 않은 서버의 DB 계정에는 이 표의 권한이 없을 수 있다.
    if (process.env.WORKSPACES_ENABLED !== 'true') {
      return [];
    }
    return this.db
      .select({
        id: workspaces.id,
        problemId: workspaces.problemId,
        state: workspaces.state,
        createdAt: workspaces.createdAt,
        endedAt: workspaces.endedAt,
        report: writtenReviews.report,
      })
      .from(workspaces)
      .leftJoin(writtenReviews, eq(writtenReviews.attemptId, workspaces.id))
      .where(
        and(
          eq(workspaces.userId, userId),
          notInArray(workspaces.state, [
            'ABANDONED',
            'INVALIDATED',
            'INCOMPLETE',
          ]),
        ),
      )
      .orderBy(asc(workspaces.createdAt));
  }

  private listFiles(): Promise<readonly Practice[]> {
    if (this.files && this.files.expiresAt > Date.now()) {
      return this.files.practices;
    }
    const practices = this.readFiles();
    const files = { expiresAt: Date.now() + FILE_CACHE_MS, practices };
    this.files = files;
    practices.catch(() => {
      // 실패한 결과를 5분 동안 돌려주지 않는다.
      if (this.files === files) {
        this.files = null;
      }
    });
    return practices;
  }

  private async readFiles(): Promise<readonly Practice[]> {
    const ids = z.array(z.string()).parse(await readProblemFile('index.json'));
    const practices = await Promise.all(
      ids.map((id) => {
        const review = practiceReviews.get(id);
        // 기업 공개 과제가 아니면 목록에 나오지 않으므로 읽지 않는다.
        return review?.basis === '기업 공개 과제'
          ? readFilePractice(id, review)
          : null;
      }),
    );
    return practices.filter((practice) => practice !== null);
  }
}
