import { usesWorkspace } from '../../../lib/server/practice-environment';
import { listPracticeStates, listSubmissionTimes } from '@project-c/database';
import { listProblems } from '../../../lib/practice-catalog';
import {
  canPost,
  getIdentityConfig,
} from '../../../lib/server/identity-config';
import { currentUser, getDatabase } from '../../../lib/server/identity';
import { readLimitedText } from '../../../lib/server/limited-text';
import { serveLocalRaon } from '../../../lib/server/local-raon';
import { z } from 'zod';
import { readHome } from '../../../lib/server/home-data';
import { findGoal } from '../../../lib/server/home-goal';
import { fetchApi } from '../../../lib/server/api';
import { homeRowSchema } from '../../(site)/home/home-schema';

const resumeSchema = z.object({
  attempt: homeRowSchema
    .pick({ id: true, attemptId: true, title: true, client: true })
    .required()
    .nullable(),
});

async function unlistedAttempt() {
  if (
    process.env.PROBLEM_CATALOG_ENABLED !== 'true' ||
    process.env.WORKSPACES_ENABLED !== 'true'
  )
    return null;
  const response = await fetchApi('/practice-problems/mine/resume');
  if (!response.ok) return null;
  return resumeSchema.parse(await response.json()).attempt;
}

const goalRequestSchema = z.strictObject({
  question: z.string().trim().min(1).max(1000),
});
const homeRequestSchema = z.union([
  z.strictObject({ action: z.literal('home') }),
  goalRequestSchema,
]);

export async function POST(request: Request): Promise<Response> {
  const config = getIdentityConfig();
  if (!config || !canPost(request.headers, config.origin))
    return new Response(null, { status: 403 });
  const user = await currentUser();
  if (!user) return new Response(null, { status: 401 });
  if (request.headers.get('content-type')?.split(';')[0] !== 'application/json')
    return new Response(null, { status: 415 });
  const raw = await readLimitedText(request.body, 8192).catch(() => null);
  if (raw === null) return new Response(null, { status: 413 });
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return new Response(null, { status: 400 });
  }
  const parsed = homeRequestSchema.safeParse(body);
  if (!parsed.success) return new Response(null, { status: 400 });
  if ('action' in parsed.data) {
    const database = getDatabase(config);
    const [problems, states, submissionTimes, resume] = await Promise.all([
      listProblems(),
      listPracticeStates(database, user.id),
      listSubmissionTimes(database, user.id),
      unlistedAttempt().catch(() => null),
    ]);
    const today = new Intl.DateTimeFormat('sv-SE', {
      timeZone: 'Asia/Seoul',
    }).format(new Date());
    const workspaces = new Set<string>();
    await Promise.all(
      problems.map(async (p) => {
        if (await usesWorkspace(p.id, p.publication)) workspaces.add(p.id);
      }),
    );
    const home = await readHome(
      { problems, states, today, submissionTimes, workspaces },
      request.signal,
    );
    // 공개 목록과 추천에는 넣지 않고 로그인한 사람의 이어 풀기 카드만 복원한다.
    if (resume && !home.problems.some((row) => row.id === resume.id)) {
      home.problems.unshift({ ...resume, state: 'in-progress' });
    }
    return Response.json(home, {
      headers: { 'Cache-Control': 'private, no-store' },
    });
  }
  return serveLocalRaon(
    new Request(request.url, {
      method: 'POST',
      headers: request.headers,
      body: raw,
      signal: request.signal,
    }),
    {
      schema: goalRequestSchema,
      enableBuild: false,
      authorizeRemote: async () => true,
      timeoutMs: 15000,
      run: async ({ question }, key, signal) => ({
        goal: await findGoal(question, key, signal),
      }),
    },
  );
}
