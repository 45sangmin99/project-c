import type { WorkspaceActivity } from '@project-c/contracts';

export type ActivityEvent = WorkspaceActivity['events'][number];
export interface FileChange {
  readonly removed: string;
  readonly added: string;
}
interface ActivityLinks {
  /** 모델 호출 번호마다 요청한 기록의 순번 */
  readonly requests: ReadonlyMap<string, number>;
  /** 답을 받은 모델 호출의 번호 */
  readonly answered: ReadonlySet<string>;
  /** 하위 에이전트마다 시작한 순서 */
  readonly agents: ReadonlyMap<string, number>;
}

/** 여러 줄에 흩어진 기록을 잇는 데 쓸 목록을 한 번만 만든다. */
export function linkActivity(events: readonly ActivityEvent[]): ActivityLinks {
  const requests = new Map<string, number>();
  const answered = new Set<string>();
  const agents = new Map<string, number>();
  for (const { type, content, agentId, sequence } of events) {
    const { callId } = content;
    if (type === 'agent.start' && agentId && !agents.has(agentId))
      agents.set(agentId, agents.size + 1);
    if (typeof callId !== 'string') continue;
    if (type === 'model.request') requests.set(callId, sequence);
    if (type === 'model.response') answered.add(callId);
  }
  return { requests, answered, agents };
}

/** 답을 받은 모델 요청은 응답 줄에 합쳐서 보여 준다. */
export function isMerged(event: ActivityEvent, links: ActivityLinks): boolean {
  const { callId } = event.content;
  return (
    event.type === 'model.request' &&
    typeof callId === 'string' &&
    links.answered.has(callId)
  );
}

export function sequenceOf(event: ActivityEvent, links: ActivityLinks): string {
  const { callId } = event.content;
  const request =
    event.type === 'model.response' && typeof callId === 'string'
      ? links.requests.get(callId)
      : undefined;
  return (request ? `#${request}, ` : '') + `#${event.sequence}`;
}

export function titleOf({ type, content }: ActivityEvent): string | null {
  if (type === 'model.request') return '모델 호출 · 답을 확인하지 못함';
  if (type === 'model.response' || type === 'model.retry')
    return content.purpose === 'compaction'
      ? '긴 대화를 줄이려고 모델 호출'
      : null;
  if (type === 'session.create' && content.fork === true)
    return '대화를 나눠 새 세션 시작';
  if (type !== 'tool.call') return null;
  if (typeof content.command === 'string') return '명령 실행 요청';
  if (Array.isArray(content.changes)) return '파일 수정 요청';
  if (content.tool === 'task_boundary') return '하위 에이전트에 맡김';
  return null;
}

function modelOf({ model, responseModel }: ActivityEvent['content']) {
  if (typeof responseModel === 'string' && responseModel !== model)
    return typeof model === 'string'
      ? `${model} 요청, ${responseModel} 응답`
      : responseModel;
  return typeof model === 'string' ? model : undefined;
}

const blocks: Record<string, string> = {
  denied: '거절해서 실행하지 않음',
  restricted: '접근할 수 없는 자료라 막음',
  cancelled: '취소해서 실행하지 않음',
};

/** Pi가 남기는 항목을 짧은 말로 바꾼다. 다른 AI의 기록에는 없는 값이다. */
export function detailsOf({ type, content }: ActivityEvent): string[] {
  const { attempt, maxAttempts, delayMs, status, blocked, reason } = content;
  const details: (string | false | undefined)[] = [];
  if (type.startsWith('model.')) {
    details.push(modelOf(content));
    if (type === 'model.retry') {
      details.push(
        content.outcome === 'success'
          ? '재시도 끝에 성공'
          : content.outcome === 'failed'
            ? '재시도했지만 실패'
            : typeof attempt === 'number' &&
              `${attempt}번째 재시도` +
                (typeof maxAttempts === 'number'
                  ? ` (최대 ${maxAttempts}번)`
                  : ''),
        typeof delayMs === 'number' && `${delayMs / 1000}초 기다림`,
      );
    } else {
      details.push(
        typeof attempt === 'number' && attempt > 1 && `${attempt}번째 시도`,
      );
    }
    details.push(
      typeof status === 'number' && status >= 400 && `오류 ${status}`,
    );
  }
  if (type === 'model.response' || type === 'agent.end') {
    details.push(
      reason === 'error' && '실패',
      reason === 'aborted' && '도중에 멈춤',
      reason === 'length' && '길이 제한에 걸림',
    );
  }
  if (type.startsWith('git.')) {
    const { branch, files, conflicts } = content;
    details.push(
      typeof branch === 'string' && branch,
      typeof files === 'number' && `파일 ${files}개`,
      typeof conflicts === 'number' &&
        conflicts > 0 &&
        `충돌 ${conflicts}곳을 풂`,
    );
  }
  details.push(
    typeof blocked === 'string' && blocks[blocked],
    content.steer === true && '답변 도중에 보냄',
  );
  return details.filter((detail) => typeof detail === 'string');
}

export function changesOf({ content }: ActivityEvent): FileChange[] {
  if (!Array.isArray(content.changes)) return [];
  return content.changes.flatMap((change) =>
    change &&
    typeof change === 'object' &&
    !Array.isArray(change) &&
    typeof change.removed === 'string' &&
    typeof change.added === 'string'
      ? [{ removed: change.removed, added: change.added }]
      : [],
  );
}
