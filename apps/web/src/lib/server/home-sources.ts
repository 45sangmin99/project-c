import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { POSTS, type HiringPost } from '../../app/(site)/home/hiring-posts';
import {
  recordsFilterSchema,
  homeRowSchema,
  sourceSchema,
  type HomeRow,
} from '../../app/(site)/home/home-schema';
import type { CatalogEntry } from '../practice-catalog';

type Problem = Pick<
  CatalogEntry,
  | 'id'
  | 'title'
  | 'job'
  | 'client'
  | 'request'
  | 'timeLimitMinutes'
  | 'hasFollowUp'
  | 'audience'
>;
type PracticeState = 'paused' | 'in-progress' | 'completed' | 'submitted';
export type Context = {
  readonly problems: Problem[];
  readonly workspaces?: Set<string>;
  readonly states: Record<string, PracticeState>;
  readonly today: string;
  readonly submissionTimes?: Record<string, number>;
};

const recordsSchema = recordsFilterSchema
  .pick({ query: true, companies: true, thisWeek: true, problemId: true })
  .extend({ source: sourceSchema.exclude(['selection']) });
type Filters = z.infer<typeof recordsSchema>;
const resultSchema = z.strictObject({ rows: z.array(homeRowSchema) });
const seoulDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' });

function endOfWeek(today: string) {
  const date = new Date(today + 'T00:00:00Z');
  date.setUTCDate(date.getUTCDate() + 6 - ((date.getUTCDay() + 6) % 7));
  return date.toISOString().slice(0, 10);
}

function normalize(value: string) {
  return value.normalize('NFKC').toLowerCase().replace(/\s/g, '');
}

// 검색에는 원본 레코드의 필드만 쓴다. 연습 과제의 출제사가 채용 기업과 다를 수 있다.
function matches(filters: Filters, names: string[], fields: string[]) {
  const aliases = names.map(normalize);
  if (
    filters.companies &&
    !filters.companies.some((name) => aliases.includes(normalize(name)))
  ) {
    return false;
  }
  const values = [...aliases, ...fields.map(normalize)];
  return (
    !filters.query ||
    filters.query
      .split(/\s+/)
      .every((term) => values.some((field) => field.includes(normalize(term))))
  );
}

function jobFields(job: HiringPost) {
  return {
    company: job.company,
    position: job.title,
    role: job.role,
    start: job.start,
    deadline: job.deadline,
    stage: job.stage,
    detail: job.detail,
    jobUrl: job.url,
    logo: job.logo,
  };
}

function problemRow(problem: Problem, context: Context): HomeRow {
  const { id } = problem;
  const timestamp = context.submissionTimes?.[id];
  const state = Object.hasOwn(context.states, id) ? context.states[id] : 'new';
  return {
    id,
    problemId: id,
    workspace: context.workspaces?.has(id) || undefined,
    client: problem.client,
    title: problem.title,
    role: problem.job,
    brief: problem.request,
    duration: problem.timeLimitMinutes ?? undefined,
    hasFollowUp: problem.hasFollowUp,
    state,
    submitted:
      state !== 'new' &&
      timestamp !== undefined &&
      Number.isFinite(new Date(timestamp).getTime())
        ? seoulDate.format(timestamp)
        : undefined,
  };
}

function isPending(row: HomeRow) {
  return (
    row.state === 'paused' ||
    row.state === 'in-progress' ||
    (row.state === 'submitted' && row.hasFollowUp)
  );
}

export function registerSources(server: McpServer, context: Context): void {
  const { problems, today } = context;
  const sunday = endOfWeek(today);
  // 공고 번호는 정렬과 마감 필터에 따라 달라지지 않도록 원본 위치로 정한다.
  const jobs = POSTS.map((job, index) => ({ job, id: 'job-' + index }))
    .filter(({ job }) => !job.deadline || job.deadline >= today)
    .sort((a, b) =>
      (a.job.deadline ?? '9999').localeCompare(b.job.deadline ?? '9999'),
    );
  const catalog = new Map(problems.map((problem) => [problem.id, problem]));
  const linkedJobs = new Map<string, HiringPost>();
  for (const { job } of jobs) {
    const id = job.banner?.practiceId;
    if (id && !linkedJobs.has(id)) {
      linkedJobs.set(id, job);
    }
  }

  function read(filters: Filters): HomeRow[] {
    if (filters.source === 'jobs') {
      return jobs.flatMap(({ job, id }) => {
        if (filters.thisWeek && (!job.deadline || job.deadline > sunday)) {
          return [];
        }
        if (
          !matches(
            filters,
            [job.company, job.brand],
            [job.title, job.role, job.stage],
          )
        ) {
          return [];
        }
        const problem = job.banner && catalog.get(job.banner.practiceId);
        if (filters.problemId && problem?.id !== filters.problemId) {
          return [];
        }
        return [
          {
            ...(problem ? problemRow(problem, context) : { id }),
            ...jobFields(job),
          },
        ];
      });
    }
    return problems.flatMap((problem) => {
      if (filters.problemId && filters.problemId !== problem.id) {
        return [];
      }
      if (
        !matches(
          filters,
          [problem.client, ...problem.client.split('·')],
          [problem.job, problem.title, problem.audience, problem.id],
        )
      ) {
        return [];
      }
      const row = problemRow(problem, context);
      if (
        (filters.source === 'attempts' && row.state === 'new') ||
        (filters.source === 'pending' && !isPending(row))
      ) {
        return [];
      }
      const job = linkedJobs.get(problem.id);
      return [job ? { ...jobFields(job), ...row } : row];
    });
  }

  server.registerTool(
    'read_records',
    {
      description:
        '채용공고, 공개 과제, 내 풀이 또는 이어서 풀 기록을 조회한다. 이번 주 마감 필터는 공고에만 적용한다.',
      inputSchema: recordsSchema,
      outputSchema: resultSchema,
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async (args) => {
      const rows = read(args);
      return {
        structuredContent: { rows },
        content: [{ type: 'text', text: JSON.stringify({ rows }) }],
      };
    },
  );
}
