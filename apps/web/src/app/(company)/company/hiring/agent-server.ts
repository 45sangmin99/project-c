import { runAgent } from './agent-run';
import type { Finding } from './agent-tools';
import { requestsPrivacy } from './agent-privacy';
import { jobStep } from '../../../../lib/hiring-plan';

// 채용 화면의 유일한 진입점. 지원하지 않는 기능의 명시적 위임만 기존 흐름으로 보낸다.
export async function runBoardAgent(
  ...params: Parameters<typeof runAgent>
): Promise<Finding[]> {
  const [ctx, job, org, question, turns, signal, progress] = params;
  const prior = turns.at(-1)?.results;
  const last =
    prior?.length === 1 && !prior[0].conversationOnly ? prior[0] : undefined;
  const selected = [...ctx.selected];
  const excluded =
    last?.boardSelection || last?.step.action === 'move'
      ? last.ids
      : (last?.remainingExcluded ?? selected);
  progress('요청에 맞는 도구를 고르고 있어요.');
  const response = await fetch('/api/company/hiring-agent', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    cache: 'no-store',
    signal,
    body: JSON.stringify({
      org,
      jobId: job.id,
      question,
      history: turns.slice(-4).map((t) => t.question),
      selected,
      previous: last?.ids ?? [],
      excluded,
      anonymous: requestsPrivacy(question, prior),
    }),
  });
  if (!response.ok) throw Error('hiring tool');
  const output:
    | { delegate: true }
    | { result: Finding; revisions?: number[]; remainingRevisions?: number[] } =
    await response.json();
  signal.throwIfAborted();
  if ('delegate' in output && output.delegate === true) {
    // Specialist delegation cannot trigger a board operation through the legacy planner.
    const answer = await runAgent(...params);
    if (
      answer.some(
        (r) =>
          r.step.action !== 'none' ||
          r.previewAction ||
          r.boardSelection ||
          r.mailDraft ||
          r.openApplication,
      )
    ) {
      const text = '작업 범위를 확인하지 못했어요. 변경된 내용은 없어요.';
      return [
        {
          step: jobStep.parse({ show: 'text' }),
          summary: text,
          text,
          details: [],
          ids: [],
        },
      ];
    }
    return answer;
  }
  if (!('result' in output)) throw Error('invalid tool response');
  const { result, revisions, remainingRevisions = [] } = output;
  const split = result.split;
  const rest = split
    ? [...split.reviewIds, ...split.rejectionIds]
    : (result.rejectionIds ?? result.remainingMemo?.personIds ?? []);
  if (revisions || result.previewAction || rest.length) {
    const board = new Map(
      ctx.people
        .filter((p) => p.jobId === job.id)
        .map((p) => [p.id, p.revision]),
    );
    if (
      !revisions ||
      (split &&
        (!split.interviewIds.length ||
          !split.assessmentIds.length ||
          result.ids.length !==
            split.interviewIds.length + split.assessmentIds.length ||
          [...split.interviewIds, ...split.assessmentIds].some(
            (id, i) => result.ids[i] !== id,
          ) ||
          result.ids.length + rest.length !==
            ctx.people.filter((p) => p.jobId === job.id && p.stage === '서류')
              .length)) ||
      rest.length !== remainingRevisions.length ||
      new Set([...rest, ...result.ids]).size !==
        rest.length + result.ids.length ||
      rest.some(
        (id, i) => !board.has(id) || board.get(id) !== remainingRevisions[i],
      ) ||
      result.ids.length !== revisions.length ||
      result.ids.some((id, i) => board.get(id) !== revisions[i])
    ) {
      const summary =
        '지원자 정보가 바뀌었어요. 보드를 새로고침한 뒤 다시 요청해 주세요.';
      return [
        {
          step: jobStep.parse({ show: 'text' }),
          ids: [],
          details: [],
          summary,
          text: summary,
        },
      ];
    }
  }
  return [result];
}
