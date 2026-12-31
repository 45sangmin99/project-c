import { z } from 'zod';

export const workspaceConsentVersion = 'attempt-evidence-v3';
export function hasWorkspaceEvidence(version: string | null | undefined) {
  return (
    version === 'attempt-evidence-v2' || version === workspaceConsentVersion
  );
}
/** 환경이 준비된 뒤 AI 도구를 선택할 수 있는 시간. 이보다 많이 남았으면 미리 만들어 두고 아직 열지 않은 것이다. */
export const WORKSPACE_LOGIN_MS = 5 * 60_000;
export const workspaceProblem = z.string().regex(/^[a-z0-9][a-z0-9-]{0,119}$/);
export const workspaceCreate = z.strictObject({
  problemId: workspaceProblem,
  problemVersionId: z.uuid().optional(),
  /** 감독을 준비하는 동안 미리 만든다. 풀이 화면을 열 때까지 준비 시간을 재지 않는다. */
  hold: z.boolean().optional(),
});
export type WorkspaceCreate = z.infer<typeof workspaceCreate>;
export const workspaceConsent = z.strictObject({
  version: z.literal(workspaceConsentVersion),
  required: z.literal(true),
  training: z.boolean(),
});
export const workspaceProvider = z.enum([
  'raon',
  'antigravity',
  'codex',
  'claude',
  'pi',
]);
export type WorkspaceProvider = z.infer<typeof workspaceProvider>;
export const workspaceStart = z.strictObject({
  provider: workspaceProvider,
  model: z.string().trim().min(1).max(160),
});
export const workspaceSubmit = z.strictObject({
  stopActiveRun: z.boolean(),
  confirmWarnings: z.boolean(),
  revision: z
    .string()
    .regex(/^[0-9a-f]{64}$/)
    .optional(),
});
export const workspaceConfirm = z.strictObject({ confirm: z.literal(true) });
export const workspaceTicket = z.strictObject({
  wsUrl: z.string(),
  ticket: z.string(),
  expiresAt: z.iso.datetime(),
});
export const workspaceState = z.enum([
  'QUEUED',
  'PREPARING',
  'READY',
  'RUNNING',
  'SAVING',
  'AWAY',
  'RECOVERING',
  'SUBMITTING',
  'SUBMITTED',
  'ABANDONED',
  'INVALIDATED',
  'INCOMPLETE',
]);
/**
 * 가상 환경을 준비하는 단계
 * - placing: 실행할 자리를 찾는다
 * - downloading: 이미지를 내려받는다
 * - connecting: 켜진 환경이 응답하기를 기다린다
 */
export const workspacePreparing = z.object({
  stage: z.enum(['placing', 'downloading', 'connecting']),
  since: z.iso.datetime(),
});
export type WorkspacePreparing = z.infer<typeof workspacePreparing>;
export const workspaceSections = z.array(
  z.object({
    title: z.string(),
    intro: z.string().optional(),
    items: z.array(z.string()),
  }),
);
export const workspaceStatus = z.object({
  attemptId: z.uuid(),
  problemVersionId: z.uuid().nullish(),
  pinnedProblem: z
    .object({
      title: z.string(),
      client: z.string(),
      request: z.string(),
      number: z.int().positive(),
      sections: workspaceSections.optional(),
    })
    .optional(),
  problemId: workspaceProblem,
  state: workspaceState,
  queuePosition: z.int().positive().optional(),
  evidenceEnabled: z.boolean().optional(),
  loginReady: z.boolean(),
  prepareUntil: z.iso.datetime().nullable(),
  extended: z.boolean(),
  deadlineAt: z.iso.datetime().nullable(),
  pausedAt: z.iso.datetime().nullable(),
  faultAt: z.iso.datetime().nullable(),
  serverTime: z.iso.datetime(),
  provider: z.string().nullable(),
  model: z.string().nullable(),
  submissionId: z.uuid().nullable(),
  fallbackAt: z.iso.datetime().nullable(),
  logsIncomplete: z.boolean(),
  followUpPending: z.boolean().optional(),
  notice: z.string().nullable(),
  submissionLimit: z.number().int().positive(),
  generation: z.number().int(),
  /** 준비하는 동안에만 있다. API를 막 다시 시작했으면 잠시 없을 수 있다. */
  preparing: workspacePreparing.nullish(),
});
export type WorkspaceStatus = z.infer<typeof workspaceStatus>;
export type WorkspaceSubmit = z.infer<typeof workspaceSubmit>;
export type WorkspaceStart = z.infer<typeof workspaceStart>;
export type WorkspaceConsent = z.infer<typeof workspaceConsent>;
export const workspaceConsentStatus = z.object({
  required: z.boolean(),
  training: z.boolean(),
  acceptedAt: z.iso.datetime().nullable(),
});

export const workspacePath = z
  .string()
  .max(1024)
  .refine(
    (path) =>
      !/[\\\p{Cc}]/u.test(path) &&
      path
        .split('/')
        .every((p) => p !== '' && p !== '.' && p !== '..' && p.length <= 255),
  );
// 브라우저는 관측한 조작만 보낸다. 본문·키 입력·클립보드·임의 순번은 받지 않는다.
const characterCount = z
  .int()
  .min(0)
  .max(16 * 1024 * 1024);
const actionTarget = {
  path: workspacePath.optional(),
  slot: z.int().min(0).max(10000).optional(),
};
export const workspaceAction = z.discriminatedUnion('action', [
  z.strictObject({
    action: z.enum([
      'fullscreen.exit',
      'tab.hidden',
      'focus.lost',
      'focus.returned',
      'preview',
      'staff.open',
    ]),
  }),
  z.strictObject({
    action: z.enum([
      'material.open',
      'edit.start',
      'edit.undo',
      'edit.redo',
      'edit.discard',
      'edit.compare',
      'edit.accept',
      'edit.reject',
      'edit.partial',
    ]),
    ...actionTarget,
  }),
  z.strictObject({
    action: z.literal('paste'),
    characters: characterCount,
    ...actionTarget,
  }),
  z.strictObject({
    action: z.literal('edit.end'),
    added: characterCount,
    removed: characterCount,
    ...actionTarget,
  }),
]);
export type WorkspaceAction = z.infer<typeof workspaceAction>;
export const browserActions = z.strictObject({
  id: z.uuid(),
  actions: z.array(workspaceAction).min(1).max(64),
});
export type BrowserActions = z.infer<typeof browserActions>;
const requestId = z.string().regex(/^[a-zA-Z0-9_.-]{1,100}$/);
export const workspaceTerminal = z.enum(['login', 'bash', 'agent']);
const empty = z.strictObject({}).optional();
export const workspaceAuth = z.strictObject({
  type: z.literal('auth'),
  ticket: z.string().regex(/^[\w-]{43}$/),
});
export const workspaceInput = z.discriminatedUnion('type', [
  z.strictObject({
    type: z.literal('login.choose'),
    data: z.strictObject({ provider: workspaceProvider }),
  }),
  z.strictObject({
    type: z.literal('login.open'),
    data: z
      .strictObject({ method: z.enum(['console', 'sso']).optional() })
      .optional(),
  }),
  z.strictObject({ type: z.literal('login.logout'), data: empty }),
  z.strictObject({ type: z.literal('agent.open'), data: empty }),
  z.strictObject({ type: z.literal('agent.close'), data: empty }),
  z.strictObject({ type: z.literal('terminal.open'), data: empty }),
  z.strictObject({ type: z.literal('terminal.close'), data: empty }),
  z.strictObject({
    type: z.literal('terminal.input'),
    data: z.strictObject({
      terminal: workspaceTerminal,
      text: z.string().max(65536),
    }),
  }),
  z.strictObject({
    type: z.literal('terminal.resize'),
    data: z.strictObject({
      terminal: workspaceTerminal,
      cols: z.int().min(2).max(500),
      rows: z.int().min(2).max(300),
    }),
  }),
  z.strictObject({
    type: z.literal('chat.send'),
    requestId,
    data: z.strictObject({
      text: z.string().trim().min(1).max(64000),
      retryOf: z.uuid().optional(),
    }),
  }),
  z.strictObject({ type: z.literal('chat.cancel'), requestId, data: empty }),
  z.strictObject({
    type: z.literal('tool.decision'),
    data: z.strictObject({
      callId: z.string().min(1).max(256),
      allow: z.boolean(),
    }),
  }),
  z.strictObject({ type: z.literal('file.list'), data: empty }),
  z.strictObject({
    type: z.literal('file.read'),
    requestId,
    data: z.strictObject({
      path: workspacePath,
      automatic: z.boolean().optional(),
    }),
  }),
  z.strictObject({
    type: z.literal('file.write'),
    requestId,
    data: z.strictObject({
      path: workspacePath,
      text: z.string().max(2 * 1024 * 1024),
    }),
  }),
  z.strictObject({
    type: z.literal('file.delete'),
    requestId,
    data: z.strictObject({ path: workspacePath }),
  }),
  z.strictObject({
    type: z.literal('web.action'),
    data: workspaceAction,
  }),
  z.strictObject({
    type: z.literal('staff.send'),
    data: z.strictObject({
      text: z.string().trim().min(1).max(8000),
    }),
  }),
]);
export type WorkspaceInput = z.infer<typeof workspaceInput>;

const fileEntry = z.object({
  path: workspacePath,
  size: z.int().nonnegative(),
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
});
export const workspaceManifest = z
  .strictObject({ files: z.array(fileEntry).max(10000) })
  .refine(
    ({ files }) =>
      new Set(files.map((f) => f.path)).size === files.length &&
      files.reduce((s, f) => s + f.size, 0) <= 1073741824,
  );
export type WorkspaceManifest = z.infer<typeof workspaceManifest>;
// Hook 본문은 선택된 도구의 공식 인터페이스가 제공한 정제된 텍스트 한 필드만 허용한다.
// 고지 버전과 실제 공급사는 수집 API가 해당 응시에서 다시 확인한다.
const hookText = z.string().max(128000).optional();
const hookTool = z.enum([
  'run_command',
  'command_status',
  'send_command_input',
  'view_file',
  'read_file',
  'list_dir',
  'list_directory',
  'find_by_name',
  'search_file',
  'grep_search',
  'write_to_file',
  'write_file',
  'replace_file_content',
  'multi_replace_file_content',
  'edit_file',
  'search_web',
  'read_url_content',
  'view_content_chunk',
  'view_code_item',
  'view_file_outline',
  'task_boundary',
  'generate_image',
  'browser_subagent',
  'other',
]);
const hookPayload = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('tool.call'),
    content: z.strictObject({ tool: hookTool, text: hookText }),
  }),
  z.object({
    type: z.literal('tool.result'),
    content: z.strictObject({
      tool: hookTool,
      text: hookText,
      outcome: z.enum(['success', 'error']),
    }),
  }),
  z.object({
    type: z.literal('agent.stop'),
    content: z.strictObject({ text: hookText }),
  }),
  z.object({
    type: z.literal('prompt.submit'),
    content: z.strictObject({ text: hookText }),
  }),
]);
export const workspaceEvent = z
  .strictObject({
    schemaVersion: z.literal(2).optional(),
    generation: z.int().nonnegative().optional(),
    provider: workspaceProvider.optional(),
    model: z.string().max(180).optional(),
    observation: z.enum(['observed', 'unobserved']).optional(),
    omittedReason: z
      .enum([
        'sensitive',
        'restricted',
        'unsupported',
        'missing',
        'binary',
        'oversize',
        'changed',
        'unlinked',
        'interrupted',
      ])
      .optional(),
    turnId: z.uuid().optional(),
    agentId: z.uuid().optional(),
    parentAgentId: z.uuid().optional(),
    toolCallId: z.uuid().optional(),
    fileChangeId: z.uuid().optional(),
    saveId: z.uuid().optional(),
    runId: z.uuid().optional(),
    sequence: z.int().positive(),
    timestamp: z.iso.datetime({ offset: true }),
    type: z.string().regex(/^[a-zA-Z0-9_.-]{1,80}$/),
    source: z.enum([
      'web',
      'terminal',
      'acp',
      'hook',
      'file',
      'gateway',
      'runner',
    ]),
    actor: z.enum(['USER', 'AI', 'UNKNOWN']),
    parentSequence: z.int().positive().nullable(),
    content: z.record(z.string(), z.json()),
  })
  .refine(
    (event) =>
      event.parentSequence === null || event.parentSequence < event.sequence,
  )
  .refine(
    (event) =>
      event.source !== 'hook' ||
      (event.actor === (event.type === 'prompt.submit' ? 'USER' : 'AI') &&
        hookPayload.safeParse(event).success &&
        (event.content.text === undefined ||
          (event.schemaVersion === 2 &&
            (event.provider === 'codex' ||
              event.provider === 'claude' ||
              (event.provider === 'antigravity' &&
                event.type.startsWith('tool.')))))),
  );
export const workspaceBatch = z
  .strictObject({
    attemptId: z.uuid(),
    batchNumber: z.int().positive(),
    events: z.array(workspaceEvent).min(1).max(1000),
  })
  .refine(({ events }) =>
    events.every(
      (event, i) => i === 0 || event.sequence === events[i - 1].sequence + 1,
    ),
  );
export type WorkspaceBatch = z.infer<typeof workspaceBatch>;
export const workspaceActivity = z.object({
  events: z.array(workspaceEvent),
  next: z.int().positive().nullable(),
  missing: z.array(z.tuple([z.int(), z.int()])),
  conflicts: z.array(z.tuple([z.int(), z.int()])),
  incomplete: z.boolean(),
  fallbackAt: z.iso.datetime().nullable(),
  unknown: z.array(z.string()),
  files: z.array(fileEntry),
});
export type WorkspaceActivity = z.infer<typeof workspaceActivity>;
export const workspaceObjects = z.strictObject({
  hashes: z.array(fileEntry.shape.sha256).max(100),
});
export const workspaceHeartbeat = z.strictObject({
  backup: z.enum(['ok', 'failed', 'unchanged']),
  sequence: z.int().nonnegative(),
  batchNumber: z.int().nonnegative(),
});

export const workspaceChatLine = z.object({
  role: z.enum(['user', 'agent', 'staff', 'me']),
  text: z.string(),
  requestId: z.string().optional(),
});
export type WorkspaceChatLine = z.infer<typeof workspaceChatLine>;
export const workspaceFileList = z.object({
  files: z.array(
    z.object({ path: workspacePath, size: z.int().nonnegative() }),
  ),
  warnings: z.array(z.string()).default([]),
});
export const workspaceFile = z.object({
  path: workspacePath,
  text: z.string(),
});
export const workspaceCreated = z.object({
  attemptId: z.uuid(),
  state: workspaceState,
});
export const workspaceError = z.object({
  retryId: z.uuid().optional(),
  code: z.string(),
  message: z.string(),
  retryable: z.boolean(),
});
