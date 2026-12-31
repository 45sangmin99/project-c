import 'server-only';
import {
  completeAttempt,
  listPracticeStates,
  loadAttempt,
  saveAttempt,
} from '@project-c/database';
import { z } from 'zod';
import { remoteSchema } from '../../../lib/desktop';
import {
  draftSchema,
  submissionSchema,
} from '../../../components/solver/attempt-schema';
import { tossFields } from '../../../components/solver/toss-materials';
import { submissionError } from '../../../components/solver/submission-fields';
import { studioSchema } from '../../../components/solver/solver';
import { currentUser, getDatabase } from '../../../lib/server/identity';
import {
  canPost,
  getIdentityConfig,
} from '../../../lib/server/identity-config';

const HEADERS = { 'Cache-Control': 'private, no-store' };
const MAX_BYTES = 2 * 1024 * 1024;
const MAX_BODY = MAX_BYTES + 1024;
const keySchema = z
  .string()
  .regex(
    /^project-c:(solver:(practice|exam)|submission):[a-zA-Z0-9_-]{1,100}$/,
  );
const bodySchema = z.strictObject({
  owner: z.uuid(),
  key: keySchema,
  value: z.unknown(),
  expectedSubmittedAt: z.number().optional(),
});
const safeFile = z
  .string()
  .max(1024)
  .refine(
    (name) =>
      !/(^|[/\\])(\.\.|\.env(?:\..*)?|\.aws|\.ssh|\.codex|\.claude|auth\.json|credentials(?:\.json)?|[^/]+\.(?:key|pem))($|[/\\])/i.test(
        name,
      ),
  );
const safeStudio = studioSchema.refine(
  (studio) =>
    studio.files.every((file) => safeFile.safeParse(file.name).success) &&
    studio.chats.every(
      (chat) =>
        !chat.attachment || safeFile.safeParse(chat.attachment.name).success,
    ),
);
const safeDraftSchema = draftSchema
  .extend({
    studio: safeStudio,
    remote: remoteSchema
      .refine(({ revision }) =>
        Object.keys(revision).every((name) => safeFile.safeParse(name).success),
      )
      .optional(),
  })
  .strict();
const safeSubmissionSchema = submissionSchema
  .extend({ studio: safeStudio })
  .strict();
function empty(status: number) {
  return new Response(null, { status, headers: HEADERS });
}
function json(result: unknown) {
  return Response.json(result, { headers: HEADERS });
}
function parseAttempt(key: string, value: unknown) {
  if (key.startsWith('project-c:submission:')) {
    const parsed = safeSubmissionSchema.safeParse(value);
    if (!parsed.success) {
      return null;
    }
    if (key === 'project-c:submission:toss-scheduling') {
      const { answers, studio } = parsed.data;
      if (
        answers?.length !== 0 ||
        tossFields.some((field) =>
          submissionError(field, studio.responses?.[field.label] ?? ''),
        )
      )
        return null;
    }
    return {
      value: parsed.data,
      state: parsed.data.answers ? 'completed' : 'submitted',
    } as const;
  }
  const parsed = safeDraftSchema.safeParse(value);
  if (!parsed.success) {
    return null;
  }
  const draft = parsed.data;
  const isActive =
    key.startsWith('project-c:solver:practice:') && !draft.submitted;
  return {
    value: draft,
    state: !isActive
      ? null
      : draft.deadline === null
        ? 'paused'
        : 'in-progress',
  } as const;
}

// Content-Length가 없는 요청도 본문을 제한한 다음 JSON으로 변환한다.
async function readBody(request: Request) {
  if (
    !request.body ||
    request.headers.get('content-type')?.split(';')[0].trim() !==
      'application/json'
  ) {
    return empty(400);
  }
  if (Number(request.headers.get('content-length')) > MAX_BODY) {
    return empty(413);
  }
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      size += value.length;
      if (size > MAX_BODY) {
        await reader.cancel();
        return empty(413);
      }
      chunks.push(value);
    }
    const parsed = bodySchema.safeParse(
      JSON.parse(Buffer.concat(chunks).toString('utf8')),
    );
    if (!parsed.success || parsed.data.value === undefined) {
      return empty(400);
    }
    if (Buffer.byteLength(JSON.stringify(parsed.data.value)) > MAX_BYTES) {
      return empty(413);
    }
    return parsed.data;
  } catch {
    return empty(400);
  } finally {
    reader.releaseLock();
  }
}

export async function GET(request: Request): Promise<Response> {
  const config = getIdentityConfig();
  if (!config) {
    return empty(401);
  }
  const params = new URL(request.url).searchParams;
  const owner = params.get('owner');
  const key = params.get('key');
  try {
    const user = await currentUser();
    if (!user) {
      return empty(401);
    }
    if (owner !== user.id) {
      return empty(403);
    }
    const db = getDatabase(config);
    if (key === null) {
      return json({ states: await listPracticeStates(db, user.id) });
    }
    if (!keySchema.safeParse(key).success) {
      return empty(400);
    }
    return json({ value: await loadAttempt(db, { userId: user.id, key }) });
  } catch {
    return empty(503);
  }
}

export async function POST(request: Request): Promise<Response> {
  const config = getIdentityConfig();
  if (!config) {
    return empty(401);
  }
  if (!canPost(request.headers, config.origin)) {
    return empty(403);
  }
  try {
    const user = await currentUser();
    if (!user) {
      return empty(401);
    }
    const body = await readBody(request);
    if (body instanceof Response) {
      return body;
    }
    if (body.owner !== user.id) {
      return empty(403);
    }
    const attempt = parseAttempt(body.key, body.value);
    if (!attempt) {
      return empty(400);
    }
    if (attempt.state === 'completed') {
      const { answers, submittedAt } = attempt.value;
      if (!answers || submittedAt !== body.expectedSubmittedAt) {
        return empty(400);
      }
      if (answers.length === 0) {
        // 질문이 없는 문제는 제출하면서 바로 끝난다. 답을 더할 앞의 제출이 없다.
        await saveAttempt(getDatabase(config), {
          userId: user.id,
          key: body.key,
          ...attempt,
        });
        return empty(204);
      }
      const saved = await completeAttempt(getDatabase(config), {
        userId: user.id,
        key: body.key,
        answers,
        expectedSubmittedAt: submittedAt,
      });
      return empty(saved ? 204 : 409);
    }
    if (body.expectedSubmittedAt !== undefined) {
      return empty(400);
    }
    await saveAttempt(getDatabase(config), {
      userId: user.id,
      key: body.key,
      ...attempt,
    });
    return empty(204);
  } catch {
    return empty(503);
  }
}
