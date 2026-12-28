import type { Trace } from '@project-c/contracts';
import { z } from 'zod';
import { makeTrace, type TrialProblem } from './trial-records';

const chatReplySchema = z.object({
  answer: z.string().trim().min(1),
  model: z.string().trim().min(1).optional(),
});

export class ChatUnavailable extends Error {}

function recentTurns(traces: readonly Trace[], problemId: string) {
  const prompts = new Map<string, string>();
  const turns: { question: string; answer: string }[] = [];
  for (const trace of traces) {
    if (trace.problemId !== problemId) {
      continue;
    }
    if (trace.actor === 'applicant' && trace.type === 'prompt') {
      prompts.set(trace.id, trace.input);
    }
    if (trace.actor === 'ai' && trace.type === 'response' && trace.parentId) {
      const question = prompts.get(trace.parentId);
      if (question && trace.output) {
        turns.push({ question, answer: trace.output });
      }
    }
  }
  return turns.slice(-4);
}

interface AskRaonProps {
  readonly problem: TrialProblem;
  readonly traces: readonly Trace[];
  readonly question: string;
  readonly signal: AbortSignal;
}

export async function askRaon({
  problem,
  traces,
  question,
  signal,
}: AskRaonProps): Promise<Trace[]> {
  signal.throwIfAborted();
  const prompt = makeTrace(problem, {
    actor: 'applicant',
    type: 'prompt',
    input: question,
    output: '',
  });
  const response = await fetch('/api/company/model', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal,
    body: JSON.stringify({
      mode: 'chat',
      title: problem.title,
      instructions: [
        problem.scenario,
        problem.instructions,
        ...problem.requirements,
        ...problem.deliverables,
      ].join('\n'),
      resources: problem.resources.map(({ name, content }) => ({
        name,
        content,
      })),
      question,
      history: recentTurns(traces, problem.id),
    }),
  });
  if (response.status === 503) {
    throw new ChatUnavailable(
      'Raon이 설정되지 않았습니다. 모의 응답으로 전환해 주세요.',
    );
  }
  if (!response.ok) {
    throw new Error(
      'Raon 응답을 받지 못했습니다. 다시 시도하거나 모의 응답을 선택해 주세요.',
    );
  }
  const reply = chatReplySchema.parse(await response.json());
  signal.throwIfAborted();
  return [
    prompt,
    makeTrace(problem, {
      actor: 'ai',
      type: 'response',
      parentId: prompt.id,
      input: reply.model ?? 'raon-1-mini',
      output: reply.answer,
    }),
  ];
}
