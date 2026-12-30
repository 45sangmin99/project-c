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
import { homeRequestSchema, runHomeMcp } from '../../../lib/server/home-mcp';

export async function POST(request: Request): Promise<Response> {
  const config = getIdentityConfig();
  if (!config || !canPost(request.headers, config.origin))
    return new Response(null, { status: 403 });
  const user = await currentUser();
  if (!user) return new Response(null, { status: 401 });
  if (request.headers.get('content-type')?.split(';')[0] !== 'application/json')
    return new Response(null, { status: 415 });
  const raw = await readLimitedText(request.body, 131072).catch(() => null);
  if (raw === null) return new Response(null, { status: 413 });
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return new Response(null, { status: 400 });
  }
  const parsed = homeRequestSchema.safeParse(body);
  if (!parsed.success) return new Response(null, { status: 400 });
  const execute = async (signal: AbortSignal, key?: string) => {
    const [problems, states, submissionTimes] = await Promise.all([
      listProblems(),
      listPracticeStates(getDatabase(config), user.id),
      listSubmissionTimes(getDatabase(config), user.id),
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
    return runHomeMcp(
      parsed.data,
      { problems, states, today, submissionTimes, workspaces },
      signal,
      key,
    );
  };
  if ('action' in parsed.data) {
    return Response.json(await execute(request.signal), {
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
      schema: homeRequestSchema,
      enableBuild: false,
      authorizeRemote: async () => true,
      timeoutMs: 45000,
      run: (_, key, signal) => execute(signal, key),
    },
  );
}
