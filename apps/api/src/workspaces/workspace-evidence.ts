import {
  workspaceBatch,
  hasWorkspaceEvidence,
  workspaceConsentVersion,
  workspaceProvider,
  type WorkspaceBatch,
} from '@project-c/contracts';
import {
  filterEvidence,
  protectedPath,
  sensitive,
  unsafeInput,
} from '@project-c/contracts/observation';
import { type Attempt, fail, isBrowserAssessment } from './workspace-policy.js';

export type Event = WorkspaceBatch['events'][number];
export type Draft = Omit<Event, 'sequence' | 'parentSequence' | 'timestamp'> & {
  timestamp?: string;
  /** 같은 서버 묶음 안에서만 해석하는 0 기반 인덱스 */
  parent?: number;
};
export const enabled = (a: Attempt): boolean =>
  hasWorkspaceEvidence(a.consentVersion);

// 실제 실행 이미지·공급사 설정이 제공하는 CLI 중 이번 응시에 선택한 도구만 본문을 허용한다.
export function cliEvidenceProviders(a: Attempt) {
  if (a.consentVersion !== workspaceConsentVersion || isBrowserAssessment(a))
    return [];
  return ['antigravity', 'codex', 'claude', 'pi'].filter(
    (name) => !a.provider || a.provider === 'choice' || a.provider === name,
  );
}
export function providerFor(a: Attempt): NonNullable<Event['provider']> {
  return isBrowserAssessment(a) ? 'raon' : workspaceProvider.parse(a.provider);
}

export function allowRaon(): boolean {
  return process.env.WORKSPACE_RAON_OPT_OUT_CONFIRMED === 'true';
}
export function checkTransfer(input: unknown, paths: string[] = []): void {
  if (!allowRaon())
    fail(
      'DISABLED',
      '서비스 계정의 데이터 이용 설정을 확인한 뒤 사용할 수 있습니다.',
      503,
    );
  if (paths.some(protectedPath) || unsafeInput(input))
    fail(
      'INPUT',
      '개인정보 또는 인증 정보가 포함된 자료를 사용할 수 없습니다.',
      400,
    );
}

// 제공 도구·모델·세대는 수집기에서 온 값을 신뢰하지 않고 인증된 응시에서 다시 구한다.
export function projectBatch(
  a: Attempt,
  batch: WorkspaceBatch,
): WorkspaceBatch {
  const provider = providerFor(a);
  const enhanced = enabled(a);
  const cliDetails = cliEvidenceProviders(a).includes(provider);
  const browser = isBrowserAssessment(a);
  const events = batch.events.map((e) => {
    const { sequence, timestamp, source, actor, parentSequence } = e;
    const allowed =
      !(source === 'web' && e.type.startsWith('chat.') && !browser) &&
      !(source === 'acp' && provider !== 'antigravity') &&
      !(source === 'runner' && !['raon', 'pi'].includes(provider)) &&
      !(source === 'hook' && ['raon', 'pi'].includes(provider));
    const safe = allowed
      ? filterEvidence(
          e,
          provider,
          enhanced,
          // Pi는 훅이 아니라 우리 Runner가 기록하므로 공급사 표시를 따로 붙이지 않는다.
          cliDetails && (provider === 'pi' || e.provider === provider),
        )
      : null;
    if (!safe || safe.type === 'observation.omitted') {
      return {
        sequence,
        timestamp,
        source: source === 'hook' ? 'runner' : source,
        actor: 'UNKNOWN',
        parentSequence: null,
        type: 'observation.omitted',
        content: {},
        ...(enhanced
          ? {
              schemaVersion: 2,
              generation: a.generation,
              provider,
              observation: 'unobserved',
              omittedReason: safe?.omittedReason ?? 'restricted',
            }
          : {}),
      };
    }
    const context = enhanced
      ? {
          schemaVersion: 2,
          generation: a.generation,
          provider,
          model:
            a.model && a.model.length <= 180 && !sensitive(a.model)
              ? a.model
              : undefined,
          observation: safe.observation,
          omittedReason: safe.omittedReason,
          agentId: e.agentId,
          parentAgentId: e.parentAgentId,
          toolCallId: e.toolCallId,
          turnId: e.turnId,
          saveId: e.saveId,
          runId: e.runId,
          fileChangeId: e.fileChangeId,
        }
      : {};
    return {
      sequence,
      timestamp,
      source,
      actor,
      parentSequence,
      ...context,
      type: safe.type,
      content: safe.content,
    };
  });
  return workspaceBatch.parse({ ...batch, events });
}
export function browserBatch(a: Attempt, items: Draft[]): WorkspaceBatch {
  const origin = a.lastSequence + 1;
  const now = new Date().toISOString();
  return projectBatch(
    a,
    workspaceBatch.parse({
      attemptId: a.id,
      batchNumber: a.lastBatch + 1,
      events: items.map(({ parent, timestamp, ...values }, i) => ({
        ...values,
        sequence: origin + i,
        timestamp: timestamp ?? now,
        parentSequence: parent === undefined ? null : origin + parent,
      })),
    }),
  );
}

export function textDiff(
  old: string,
  text: string,
): { start: number; removed: string; added: string } {
  let start = 0,
    end = 0;
  while (
    start < old.length &&
    start < text.length &&
    old[start] === text[start]
  )
    start++;
  while (
    start + end < old.length &&
    start + end < text.length &&
    old[old.length - end - 1] === text[text.length - end - 1]
  )
    end++;
  return {
    start,
    removed: old.slice(start, old.length - end),
    added: text.slice(start, text.length - end),
  };
}

export function capabilities(a: Attempt): {
  observed: string[];
  unknown: string[];
} {
  const provider = providerFor(a);
  const personal = provider === 'claude' || provider === 'codex';
  const details = cliEvidenceProviders(a).includes(provider);
  const browser = isBrowserAssessment(a);
  return {
    observed: [
      'web.action',
      'file.hash',
      'file.diff',
      'saveId',
      ...(browser
        ? []
        : ['terminal.command', 'terminal.exit', 'test.result', 'connection']),
      ...(personal ? [] : ['chat.send', 'chat.answer', 'durationMs']),
      ...(details ? ['toolArguments'] : []),
      // Pi의 명령 출력은 테스트 요약만 남긴다.
      ...(details && provider !== 'pi' ? ['toolOutput'] : []),
      ...(details && personal ? ['promptBody', 'responseBody'] : []),
      ...(provider === 'raon' && browser
        ? ['chat.failure', 'chat.cancel']
        : ['toolCallId', 'tool.result']),
      ...(provider === 'pi' ? ['model.request', 'model.retry', 'agent'] : []),
    ],
    unknown: [
      'billing',
      'intent',
      'unreportedUsage',
      'unidentifiedAgent',
      ...(personal && !details
        ? ['promptBody', 'responseBody', 'toolArguments', 'toolOutput']
        : []),
      ...(provider === 'pi' ? ['toolOutput'] : []),
      ...(browser ? ['terminal', 'cli'] : []),
    ],
  };
}
