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
export const MUSINSA_CODEX = 'gpt-5.3-codex';
export const workspaceCreate = z.strictObject({
  musinsaCodex: z.literal(true).optional(),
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
const staffId = z.string().regex(/^[a-z0-9][a-z0-9-]{0,39}$/);
/** 응시자가 질문하는 담당자. 담당자가 아는 조건은 여기에 넣지 않는다. */
export const workspaceStaff = z.object({
  id: staffId,
  name: z.string().min(1).max(30),
  team: z.string().max(40),
  /** 무엇을 물어볼 수 있는지 */
  role: z.string().max(80),
  /** 풀이를 시작할 때 먼저 와 있는 말과 파일. 파일은 작업 폴더 기준 경로다. */
  opening: z
    .array(
      z.union([
        z.object({ text: z.string().min(1).max(500) }),
        z.object({
          file: z.string().min(1).max(300),
          note: z.string().max(60).optional(),
        }),
      ]),
    )
    .max(5)
    .optional(),
});
export type WorkspaceStaff = z.infer<typeof workspaceStaff>;
export const workspaceStaffList = z
  .array(workspaceStaff)
  .max(8)
  .refine((list) => new Set(list.map(({ id }) => id)).size === list.length);
export const workspaceDeliverables = z.array(
  z.object({
    label: z.string(),
    /** 하나라도 있으면 된다. 끝이 /이면 폴더 아래의 파일을 본다. */
    paths: z.array(z.string()).min(1),
    exclude: z.array(z.string()).optional(),
  }),
);
export type WorkspaceDeliverable = z.infer<
  typeof workspaceDeliverables
>[number];
export const workspaceStatus = z.object({
  trial: z
    .object({
      expiresAt: z.iso.datetime().nullable(),
      idleAt: z.iso.datetime().nullable(),
      reviewed: z.boolean(),
      analysisPending: z.boolean(),
      analysisError: z.string().nullable(),
      retentionHours: z.int().positive(),
    })
    .optional(),
  attemptId: z.uuid(),
  problemVersionId: z.uuid().nullish(),
  pinnedProblem: z
    .object({
      title: z.string(),
      client: z.string(),
      request: z.string(),
      number: z.int().positive(),
      sections: workspaceSections.optional(),
      /** 없으면 담당자 한 명, 빈 목록이면 질문할 사람이 없는 문제다. */
      staff: workspaceStaffList.optional(),
      deliverables: workspaceDeliverables.optional(),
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
export const trialInfo = z.object({
  available: z.boolean(),
  problemVersionId: z.uuid().nullable(),
  durationSeconds: z.int().positive().nullable(),
  retentionHours: z.int().positive(),
  attempts: z.array(workspaceStatus),
  activeProblemId: workspaceProblem.nullable(),
});
export type TrialInfo = z.infer<typeof trialInfo>;
export const trialCreate = z.strictObject({
  problemId: workspaceProblem,
  problemVersionId: z.uuid(),
  consent: workspaceConsent.extend({ training: z.literal(false) }),
});
export type TrialCreate = z.infer<typeof trialCreate>;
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
/** AI와의 대화 하나. 처음부터 있는 대화는 main이고, 나머지는 브라우저가 번호를 정해 만든다. */
export const workspaceSession = z.union([z.literal('main'), z.uuid()]);
export type WorkspaceSession = z.infer<typeof workspaceSession>;
export const workspaceApproval = z.enum(['ask', 'auto']);
export type WorkspaceApproval = z.infer<typeof workspaceApproval>;
export const workspaceThinking = z.enum([
  'off',
  'minimal',
  'low',
  'medium',
  'high',
  'xhigh',
  'max',
]);
export type WorkspaceThinking = z.infer<typeof workspaceThinking>;
/** 브라우저가 줄여서 보내는 그림. 한 요청에 네 장까지이고 합쳐도 중계 한도(12MB)를 넘지 않는다. */
export const MAX_CHAT_IMAGES = 4;
export const MAX_CHAT_IMAGE_LENGTH = 2 * 1024 * 1024;
export const workspaceImage = z.strictObject({
  mimeType: z.enum(['image/png', 'image/jpeg', 'image/webp', 'image/gif']),
  data: z.base64().min(1).max(MAX_CHAT_IMAGE_LENGTH),
});
export type WorkspaceImage = z.infer<typeof workspaceImage>;
/** 워크트리의 폴더 이름. main은 제출하는 작업 폴더다. */
export const workspaceTree = z
  .string()
  .regex(/^[\p{L}\p{N}_-][\p{L}\p{N}_.-]{0,60}$/u);
const branchName = z
  .string()
  .max(60)
  .regex(/^[\p{L}\p{N}_][\p{L}\p{N}_-]*(?:[./][\p{L}\p{N}_-]+)*$/u);
const commitId = z.string().regex(/^[a-f0-9]{40}$/);
const previewPort = z.int().min(1024).max(65535);
/** 확인한 내용. 담당자의 답을 옮긴 것이면 누구의 몇 번째 말인지 함께 둔다. */
export const workspaceNotes = z
  .array(
    z.strictObject({
      id: z.string().max(60),
      text: z.string().max(2000),
      source: z.string().max(80).optional(),
    }),
  )
  .max(100);
export type WorkspaceNote = z.infer<typeof workspaceNotes>[number];
const sessionTitle = z.string().trim().min(1).max(80);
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
      session: workspaceSession.optional(),
      /** AI가 일하는 중일 때 끝나기를 기다릴지(queue), 하던 일에 바로 전할지(steer) */
      when: z.enum(['queue', 'steer']).optional(),
      images: z.array(workspaceImage).max(MAX_CHAT_IMAGES).optional(),
    }),
  }),
  z.strictObject({
    type: z.literal('chat.cancel'),
    requestId,
    data: z.strictObject({ session: workspaceSession.optional() }).optional(),
  }),
  z.strictObject({
    type: z.literal('chat.queue'),
    data: z.strictObject({
      session: workspaceSession,
      requestId,
      action: z.enum(['now', 'remove']),
    }),
  }),
  z.strictObject({
    type: z.literal('tool.decision'),
    data: z.strictObject({
      callId: z.string().min(1).max(256),
      allow: z.boolean(),
      /** 이 세션에서는 더 묻지 않는다. */
      always: z.boolean().optional(),
    }),
  }),
  z.strictObject({
    type: z.literal('session.create'),
    data: z.strictObject({
      id: z.uuid(),
      title: sessionTitle.optional(),
      /** 이 요청의 답까지 이어받는다. */
      from: z.strictObject({ session: workspaceSession, requestId }).optional(),
      tree: workspaceTree.optional(),
    }),
  }),
  z.strictObject({
    type: z.literal('session.update'),
    data: z.strictObject({
      session: workspaceSession,
      title: sessionTitle.optional(),
      approval: workspaceApproval.optional(),
      thinking: workspaceThinking.optional(),
      tree: workspaceTree.optional(),
    }),
  }),
  z.strictObject({
    type: z.literal('session.remove'),
    data: z.strictObject({ session: workspaceSession }),
  }),
  z.strictObject({
    type: z.literal('session.undo'),
    data: z.strictObject({ session: workspaceSession, requestId }),
  }),
  z.strictObject({
    type: z.literal('step.read'),
    requestId,
    data: z.strictObject({
      session: workspaceSession,
      callId: z.string().min(1).max(256),
    }),
  }),
  z.strictObject({
    type: z.literal('shell.open'),
    data: z.strictObject({ id: z.uuid(), tree: workspaceTree.optional() }),
  }),
  z.strictObject({
    type: z.literal('shell.close'),
    data: z.strictObject({ id: z.uuid() }),
  }),
  z.strictObject({
    type: z.literal('shell.input'),
    data: z.strictObject({ id: z.uuid(), text: z.string().max(65536) }),
  }),
  z.strictObject({
    type: z.literal('shell.resize'),
    data: z.strictObject({
      id: z.uuid(),
      cols: z.int().min(2).max(500),
      rows: z.int().min(2).max(300),
    }),
  }),
  z.strictObject({
    type: z.literal('git.diff'),
    requestId,
    data: z.strictObject({
      tree: workspaceTree,
      path: workspacePath,
      /** 커밋 전(head), main과 비교(main), 또는 커밋 번호 */
      from: z.union([z.enum(['head', 'main']), commitId]),
    }),
  }),
  z.strictObject({
    type: z.literal('git.show'),
    requestId,
    data: z.strictObject({ commit: commitId }),
  }),
  z.strictObject({
    type: z.literal('git.plan'),
    requestId,
    data: z.strictObject({ branch: branchName }),
  }),
  z.strictObject({
    type: z.literal('git.commit'),
    requestId,
    data: z.strictObject({
      tree: workspaceTree,
      message: z.string().trim().min(1).max(4000),
      paths: z.array(workspacePath).min(1).max(2000),
    }),
  }),
  z.strictObject({
    type: z.literal('git.tree'),
    requestId,
    data: z.strictObject({ branch: branchName, from: branchName.optional() }),
  }),
  z.strictObject({
    type: z.enum(['git.branch', 'git.switch']),
    requestId,
    data: z.strictObject({ tree: workspaceTree, branch: branchName }),
  }),
  z.strictObject({
    type: z.literal('git.merge'),
    requestId,
    data: z.strictObject({
      branch: branchName,
      /** 계획을 볼 때의 두 브랜치. 그사이 바뀌었으면 합치지 않는다. */
      ours: commitId,
      theirs: commitId,
      resolutions: z
        .record(
          workspacePath,
          z.union([
            z.strictObject({ text: z.string().max(2 * 1024 * 1024) }),
            z.strictObject({ side: z.enum(['ours', 'theirs']) }),
          ]),
        )
        .optional(),
    }),
  }),
  z.strictObject({
    type: z.literal('file.list'),
    data: z.strictObject({ tree: workspaceTree.optional() }).optional(),
  }),
  z.strictObject({
    type: z.literal('file.read'),
    requestId,
    data: z.strictObject({
      path: workspacePath,
      automatic: z.boolean().optional(),
      tree: workspaceTree.optional(),
    }),
  }),
  z.strictObject({
    type: z.literal('file.write'),
    requestId,
    data: z.strictObject({
      path: workspacePath,
      text: z.string().max(2 * 1024 * 1024),
      tree: workspaceTree.optional(),
    }),
  }),
  z.strictObject({
    type: z.literal('file.delete'),
    requestId,
    data: z.strictObject({
      path: workspacePath,
      tree: workspaceTree.optional(),
    }),
  }),
  z.strictObject({
    type: z.literal('web.action'),
    data: workspaceAction,
  }),
  z.strictObject({
    type: z.literal('staff.send'),
    data: z.strictObject({
      text: z.string().trim().min(1).max(8000),
      /** 누구에게 묻는지. 담당자가 한 명이면 넣지 않아도 된다. */
      person: staffId.optional(),
      /** 답장하는 담당자의 말 */
      quote: z.string().max(300).optional(),
    }),
  }),
  // 응시자가 켠 서버를 웹 화면으로 볼 주소를 받는다. 중계 서버가 답한다.
  z.strictObject({
    type: z.literal('preview.open'),
    requestId,
    data: z.strictObject({ port: previewPort }),
  }),
  z.strictObject({
    type: z.literal('preview.fetch'),
    requestId,
    data: z.strictObject({
      port: previewPort,
      path: z.string().startsWith('/').max(2000),
    }),
  }),
  z.strictObject({
    type: z.literal('preview.command'),
    requestId,
    data: z.strictObject({ tree: workspaceTree.optional() }),
  }),
  z.strictObject({
    type: z.literal('notes.save'),
    data: z.strictObject({ items: workspaceNotes }),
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
  sessionId: z.string().optional(),
  previousTurn: z.number().int().nonnegative().optional(),
  role: z.enum(['user', 'agent', 'staff', 'me']),
  text: z.string(),
  requestId: z.string().optional(),
  person: z.string().optional(),
  at: z.number().optional(),
  quote: z.string().optional(),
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
