import type { AttemptReplay } from '@project-c/contracts';
import { readLimitedText } from '@project-c/contracts/raon';
import { z } from 'zod';
import { reviewPrompt } from './conversation-review-prompt.js';
import { readGateway } from './model-relay.js';
import { chatText } from './raon-feedback.js';
import { checkTransfer } from './workspace-evidence.js';

type Turns = AttemptReplay['turns'];
const model = 'gpt-6.2-sol';
const quote = z.string().trim().max(160).default('');
const effects = {
  exposed: '!!',
  narrowed: '!',
  corrected: '!',
  promising: '!?',
  approved: '✓',
  progressed: '✓',
  unclear: '—',
  repeated: '?!',
  skipped: '?!',
  risk: '?!',
  broken: '??',
} as const;
const turnAdvice = z.strictObject({
  effect: z.enum(Object.keys(effects) as (keyof typeof effects)[]),
  mark: z.enum(Object.values(effects)),
  decision: quote,
  check: quote,
  outcome: quote,
  title: z.string().trim().min(1).max(60),
  review: z.string().trim().min(1).max(320),
  retry: z.string().trim().max(220),
});

export const conversationReview = z.strictObject({
  summary: z.string().trim().min(1).max(800),
  notes: z.array(turnAdvice.extend({ turn: z.int().positive() })),
});
export type ConversationReview = z.infer<typeof conversationReview>;
const rawReview = conversationReview.extend({
  notes: z.array(
    turnAdvice.omit({ mark: true }).extend({ turn: z.int().positive() }),
  ),
});
export function reviewHistory(turns: Turns) {
  const sessions = new Map<string, number>();
  const latest = new Map<string, number>();
  return turns.map((row, index) => {
    const id = row.sessionId ?? 'main';
    if (!sessions.has(id)) sessions.set(id, sessions.size + 1);
    const previousTurn = row.previousTurn ?? latest.get(id) ?? 0;
    if (row.reply) latest.set(id, index + 1);
    return {
      turn: index + 1,
      session: sessions.get(id),
      previousTurn,
      replyAfter: row.reply ? (row.replyAfter ?? index + 1) : null,
      prompt: chatText(row.prompt),
      reply: chatText(row.reply) ?? '',
    };
  });
}

async function askSol(data: string, count: number) {
  const gateway = process.env.AI_GATEWAY_URL && readGateway();
  if (!gateway || !gateway.url.startsWith('https://'))
    throw Error('review gateway unavailable');
  const res = await fetch(gateway.url + '/chat/completions', {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(180000),
    headers: {
      'Content-Type': 'application/json',
      Authorization: 'Bearer ' + gateway.key,
    },
    body: JSON.stringify({
      model,
      stream: false,
      store: false,
      reasoning_effort: 'low',
      max_completion_tokens: Math.min(65536, 1500 + count * 600),
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: reviewPrompt },
        { role: 'user', content: data },
      ],
    }),
  });
  if (!res.ok) throw Error('review gateway ' + res.status);
  const raw = await readLimitedText(res.body, 2 * 1024 * 1024);
  const message = z
    .object({
      choices: z
        .array(z.object({ message: z.object({ content: z.string() }) }))
        .min(1),
    })
    .parse(JSON.parse(raw ?? ''));
  return JSON.parse(message.choices[0].message.content) as unknown;
}

export function verifyAdvice(
  input: { prompt: string; reply: string },
  value: unknown,
) {
  const result = turnAdvice.omit({ mark: true }).parse(value);
  const advice = { ...result, mark: effects[result.effect] };
  checkTransfer(advice);
  const { decision, check, outcome } = advice;
  const grounded =
    decision.length >= 4 &&
    input.prompt.includes(decision) &&
    outcome.length >= 4 &&
    input.reply.includes(outcome);
  if (
    advice.mark === '!!' &&
    (!grounded ||
      check.length < 4 ||
      !input.prompt.includes(check) ||
      decision.includes(check) ||
      check.includes(decision))
  )
    advice.mark = '!';
  if (advice.mark === '??' && !grounded) advice.mark = '?!';
  if (advice.mark.includes('?') && !advice.retry) throw Error('missing retry');
  return advice;
}

export async function judgeTurns(
  turns: Turns,
  ask = askSol,
): Promise<ConversationReview> {
  const history = reviewHistory(turns);
  const targets = history.filter((t) => t.prompt).map((t) => t.turn);
  if (!targets.length) throw Error('no reviewable requests');
  checkTransfer(history);
  const result = rawReview.parse(
    await ask(JSON.stringify({ history, targets }), targets.length),
  );
  checkTransfer(result);
  const remaining = new Set(targets);
  const notes = result.notes.map(({ turn, ...raw }) => {
    if (!remaining.delete(turn)) throw Error('unexpected turn');
    const row = history[turn - 1];
    return {
      turn,
      ...verifyAdvice({ prompt: row.prompt!, reply: row.reply }, raw),
    };
  });
  if (remaining.size) throw Error('incomplete review');
  return {
    summary: result.summary,
    notes: notes.sort((a, b) => a.turn - b.turn),
  };
}
