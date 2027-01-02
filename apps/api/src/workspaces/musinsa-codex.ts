import { MUSINSA_CODEX } from '@project-c/contracts';
import { readLimitedText } from '@project-c/contracts/raon';
import { z } from 'zod';
import { readGateway } from './model-relay.js';
import { podSettings } from './pod-spec.js';
import { checkTransfer } from './workspace-evidence.js';
import { fail, type Attempt, expired } from './workspace-policy.js';
import type { WorkspaceStore } from './workspace-store.js';
import { problemVersions } from '@project-c/database';
import { and, eq } from 'drizzle-orm';

export const planningInput = z.strictObject({
  prompt: z.string().trim().min(1).max(2000),
  history: z
    .array(
      z.strictObject({
        prompt: z.string().max(2000),
        reply: z.string().max(4000),
      }),
    )
    .max(3),
});
const output = z.object({
  choices: z
    .array(
      z.object({
        message: z.object({ content: z.string().trim().min(1).max(4000) }),
      }),
    )
    .min(1),
});
const limits = new Map<
  string,
  { until: number; count: number; busy: boolean }
>();
export function codexModels(problemId: string, allowed?: string[]) {
  if (problemId !== 'musinsa' || (allowed && !allowed.includes(MUSINSA_CODEX)))
    fail('MODEL', '이 문제에서 Codex를 사용할 수 없습니다.', 403);
  return [MUSINSA_CODEX];
}

export function checkPlanning(a: Attempt, spec: unknown) {
  if (
    a.problemId !== 'musinsa' ||
    a.guestId ||
    a.startedAt ||
    a.endedAt ||
    !['QUEUED', 'PREPARING', 'READY'].includes(a.state) ||
    (a.prepareUntil && expired(a.prepareUntil))
  )
    fail('STATE', '실행 환경 준비 중에만 사용할 수 있습니다.', 403);
  const settings = podSettings.parse(spec);
  if (
    settings.provider !== 'pi' ||
    settings.pi?.api !== 'openai-completions' ||
    settings.pi.models.length !== 1 ||
    settings.pi.models[0].id !== MUSINSA_CODEX
  )
    fail('MODEL', 'Codex로 시작한 연습이 아닙니다.', 403);
}

// 실행기 준비 중에는 공개 문제 설명과 대화만 전달한다. 도구와 파일 권한은 시작 후 Pi가 관리한다.
export async function planWithCodex(
  store: WorkspaceStore,
  user: string,
  id: string,
  body: z.infer<typeof planningInput>,
) {
  const a = await store.owned(user, id);
  if (a.problemId !== 'musinsa' || !a.problemVersionId)
    fail('STATE', '무신사 연습을 확인해 주세요.', 403);
  checkPlanning(a, (await store.task(a)).podSpec);
  const gateway = process.env.AI_GATEWAY_URL && readGateway();
  if (!gateway || !gateway.url.startsWith('https://'))
    fail('MODEL', 'Codex 게이트웨이를 확인해 주세요.', 503);
  const [brief] = await store.db
    .select({ title: problemVersions.title, request: problemVersions.request })
    .from(problemVersions)
    .where(
      and(
        eq(problemVersions.id, a.problemVersionId),
        eq(problemVersions.problemId, a.problemId),
      ),
    );
  if (!brief) fail('INPUT', '문제를 확인해 주세요.', 404);
  checkTransfer(body);
  const now = Date.now();
  for (const [k, v] of limits) if (!v.busy && v.until <= now) limits.delete(k);
  const quota = limits.get(user) ?? {
    until: now + 300000,
    count: 0,
    busy: false,
  };
  if (quota.busy || quota.count >= 6)
    fail('BUSY', '잠시 후 다시 시도해 주세요.', 429);
  quota.count++;
  quota.busy = true;
  limits.set(user, quota);
  try {
    const response = await fetch(gateway.url + '/chat/completions', {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(25000),
      headers: {
        authorization: 'Bearer ' + gateway.key,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        model: MUSINSA_CODEX,
        store: false,
        stream: false,
        max_completion_tokens: 1400,
        messages: [
          {
            role: 'system',
            content:
              '무신사 코딩 과제의 구현 준비를 돕는다. 공개 설명 범위에서 간결하게 한국어로 답한다. 아직 파일 접근과 실행은 불가능하다. 구현이나 테스트를 완료했다고 말하지 않는다.\n' +
              brief.title +
              '\n' +
              brief.request,
          },
          ...body.history.flatMap((h) => [
            { role: 'user', content: h.prompt },
            { role: 'assistant', content: h.reply },
          ]),
          { role: 'user', content: body.prompt },
        ],
      }),
    });
    if (!response.ok) fail('MODEL', 'Codex 응답을 받지 못했습니다.', 503);
    const reply = output.parse(
      JSON.parse((await readLimitedText(response.body, 262144)) ?? ''),
    ).choices[0].message.content;
    checkTransfer(reply);
    return { reply };
  } finally {
    quota.busy = false;
  }
}
