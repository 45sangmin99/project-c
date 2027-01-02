import type { ReviewChanges } from './review-changes.js';
import type { AttemptReplay } from '@project-c/contracts';
import { readLimitedText } from '@project-c/contracts/raon';
import { z } from 'zod';
import { promptForTurns } from './conversation-review-prompt.js';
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
  checkTurn: z.int().nonnegative().optional(),
  outcomeTurn: z.int().nonnegative().optional(),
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
export function reviewHistory(
  turns: Turns,
  changes: (ReviewChanges | undefined)[] = [],
) {
  const sessions = new Map<string, number>();
  const latest = new Map<string, number>();
  return turns.map((row, index) => {
    const id = row.sessionId ?? 'main';
    if (!sessions.has(id)) sessions.set(id, sessions.size + 1);
    const previousTurn = row.previousTurn ?? latest.get(id) ?? 0;
    if (row.reply) latest.set(id, index + 1);
    const prompt = chatText(row.prompt);
    return {
      turn: index + 1,
      session: sessions.get(id),
      ...(id.startsWith('staff:') ? { channel: 'staff' } : {}),
      previousTurn,
      replyAfter: row.reply ? (row.replyAfter ?? index + 1) : null,
      ...(prompt && changes[index] ? { changes: changes[index] } : {}),
      prompt,
      reply: chatText(row.reply) ?? '',
    };
  });
}

async function askSol(data: string, count: number, instruction: string) {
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
        { role: 'system', content: instruction },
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

type History = ReturnType<typeof reviewHistory>;

// 결과를 낸 요청부터 실제로 읽을 수 있었던 응답만 역추적한다.
function follows(history: History, from: number, to: number) {
  const first = history[from - 1];
  let row = history[to - 1];
  if (!first?.prompt || !row?.prompt || to < from) return false;
  while (row.turn > from) {
    const parent = history[row.previousTurn - 1];
    if (
      !parent?.prompt ||
      parent.session !== row.session ||
      parent.turn >= row.turn ||
      !parent.reply ||
      parent.replyAfter === null ||
      parent.replyAfter < parent.turn ||
      parent.replyAfter >= row.turn
    )
      return false;
    row = parent;
  }
  return row.turn === from;
}

export function verifyAdvice(
  input: { prompt: string; reply: string },
  value: unknown,
  context?: { history: History; turn: number; used: Set<string> },
) {
  const result = turnAdvice.omit({ mark: true }).parse(value);
  const advice = { ...result, mark: effects[result.effect] };
  checkTransfer(advice);
  const { decision, check, outcome } = advice;
  const turn = context?.turn ?? 1;
  const checkTurn = advice.checkTurn ?? turn;
  const outcomeTurn = advice.outcomeTurn ?? turn;
  const linked = (a: number, b: number) =>
    context ? follows(context.history, a, b) : a === turn && b === turn;
  const reply = context ? context.history[outcomeTurn - 1]?.reply : input.reply;
  const prompt = context
    ? context.history[checkTurn - 1]?.prompt
    : input.prompt;
  const grounded =
    context?.history[outcomeTurn - 1]?.channel !== 'staff' &&
    decision.length >= 4 &&
    input.prompt.includes(decision) &&
    outcome.length >= 4 &&
    reply?.includes(outcome) &&
    linked(turn, outcomeTurn);
  if (advice.mark === '!!') {
    const key = JSON.stringify([outcomeTurn, outcome]);
    const distinct =
      checkTurn !== turn ||
      input.prompt.indexOf(decision) + decision.length <=
        input.prompt.indexOf(check) ||
      input.prompt.indexOf(check) + check.length <=
        input.prompt.indexOf(decision);
    if (
      !grounded ||
      check.length < 4 ||
      !prompt?.includes(check) ||
      !linked(turn, checkTurn) ||
      !linked(checkTurn, outcomeTurn) ||
      !distinct ||
      decision.includes(check) ||
      check.includes(decision) ||
      context?.used.has(key)
    ) {
      advice.mark = '!';
      advice.effect = 'narrowed';
    } else context?.used.add(key);
  }
  if (advice.mark === '??' && !grounded) {
    advice.mark = '?!';
    advice.effect = 'risk';
  }
  if (advice.mark.includes('?') && !advice.retry) throw Error('missing retry');
  return advice;
}

export async function judgeTurns(
  turns: Turns,
  ask = askSol,
  changes: (ReviewChanges | undefined)[] = [],
): Promise<ConversationReview> {
  const history = reviewHistory(turns, changes);
  const targets = history.filter((t) => t.prompt).map((t) => t.turn);
  if (!targets.length) throw Error('no reviewable requests');
  checkTransfer(history);
  const result = rawReview.parse(
    await ask(
      JSON.stringify({ history, targets }),
      targets.length,
      promptForTurns(turns),
    ),
  );
  checkTransfer(result);
  const remaining = new Set(targets);
  const used = new Set<string>();
  const notes = result.notes
    .sort((a, b) => a.turn - b.turn)
    .map(({ turn, ...raw }) => {
      if (!remaining.delete(turn)) throw Error('unexpected turn');
      const row = history[turn - 1];
      if (!row.prompt) throw Error('missing prompt');
      return {
        turn,
        ...verifyAdvice({ prompt: row.prompt, reply: row.reply }, raw, {
          history,
          turn,
          used,
        }),
      };
    });
  if (remaining.size) throw Error('incomplete review');
  return {
    summary: result.summary,
    notes,
  };
}
