'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  workspaceTicket,
  workspaceProvider,
  workspaceTerminal,
  workspaceChatLine,
  workspaceFileList,
  workspaceFile,
  type WorkspaceInput,
  type WorkspaceStatus,
} from '@project-c/contracts';
import { z } from 'zod';
import { redactText } from '@project-c/contracts/observation';
import { api, attemptPath } from './api';

const permission = z.object({ callId: z.string(), summary: z.string() });
const step = permission.extend({ status: z.string() });
const dialogue = z.object({
  messages: z.array(workspaceChatLine),
  active: z.string().nullable(),
  partial: z.string(),
  permissions: z.array(permission),
  progress: z.array(step),
  interrupted: z.boolean(),
  models: z.array(z.string()),
  model: z.string().optional(),
});
const session = dialogue.extend({
  provider: workspaceProvider.nullish(),
  providers: z.array(workspaceProvider).optional(),
  loginReady: z.boolean(),
  state: z.string(),
  pausedSince: z.number().optional(),
  history: z.array(workspaceChatLine),
  staff: z.array(workspaceChatLine),
  terminals: z.array(workspaceTerminal),
  shellTail: z.string(),
});
const base = z.object({ type: z.string() });
const textPart = z.object({ text: z.string(), requestId: z.string() });
const message = z.object({ text: z.string() });
export const issues: Record<string, string> = {
  LOGIN_REQUIRED: '로그인 상태를 확인해 주세요.',
  MODEL: '선택한 도구를 사용할 수 없습니다.',
  DUPLICATE:
    '다른 창에서 동시에 접속해 두 연결을 종료했습니다. 한 창에서만 다시 연결해 주세요.',
  CLI: 'AI 세션을 열지 못했습니다. 다시 시도해 주세요.',
  STATE: '현재는 입력할 수 없습니다. 응시 상태를 확인해 주세요.',
  BUSY: '현재 작업이 끝난 뒤 다시 질문해 주세요.',
  SESSION_LIMIT:
    '한 번에 세 세션까지 일할 수 있고, 세션은 12개까지 만들 수 있습니다. 다른 세션이 끝난 뒤 다시 시도해 주세요.',
  SHELL_LIMIT: '터미널은 8개까지 열 수 있습니다.',
  CONFLICT: '대화가 그사이 바뀌어 처리하지 못했습니다. 다시 시도해 주세요.',
  OVERSIZE: '파일이나 작업 공간의 용량을 초과했습니다.',
  PREVIEW_LIMIT: '2MB 이하의 텍스트 파일만 편집할 수 있습니다.',
  BINARY: '바이너리 파일은 편집할 수 없습니다.',
  PATH: '작업 폴더 안의 파일 이름을 확인해 주세요.',
  SENSITIVE: '인증 정보로 보이는 내용은 저장할 수 없습니다.',
  ENOENT: '파일을 찾지 못했습니다. 파일 목록을 새로고침해 주세요.',
  TICKET: '접속권이 만료되었습니다. 다시 연결해 주세요.',
  AUTH: 'Sphinx에 다시 로그인해 주세요.',
};
export type TerminalKind = z.infer<typeof workspaceTerminal>;
export type TerminalSink = (text: string) => void;
export type FileData = z.infer<typeof workspaceFile>;
export type FileList = z.infer<typeof workspaceFileList>['files'];
export type PracticeLink = ReturnType<typeof usePracticeLink>;
const blank = {
  messages: [],
  active: null,
  partial: '',
  permissions: [],
  progress: [],
  interrupted: false,
  models: [],
  loginReady: false,
  state: '',
  history: [],
  staff: [],
  terminals: [],
  shellTail: '',
};

/** onPacket은 서버가 보낸 것을 그대로 받는다. 이 훅이 모으지 않는 것을 새 풀이 화면이 직접 읽는다. */
export function usePracticeLink(
  attempt: WorkspaceStatus | null,
  onPacket?: (packet: unknown) => void,
) {
  const listener = useRef(onPacket);
  useEffect(() => {
    listener.current = onPacket;
  });
  const id = attempt?.attemptId;
  const generation = attempt?.generation;
  const isTrial = !!attempt?.trial;
  const available = attempt?.state === 'READY' || attempt?.state === 'RUNNING';
  const [version, setVersion] = useState(0);
  const [connected, setConnected] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [notice, setNotice] = useState('');
  const [current, setCurrent] = useState<z.infer<typeof session>>(blank);
  const [files, setFiles] = useState<FileList>([]);
  const [opened, setOpened] = useState<
    (FileData & { requestId: string }) | null
  >(null);
  const [saved, setSaved] = useState<{
    path: string;
    requestId: string;
  } | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const socket = useRef<WebSocket | null>(null);
  const outputs = useRef<Partial<Record<TerminalKind, TerminalSink>>>({});
  const attach = useCallback((kind: TerminalKind, sink: TerminalSink) => {
    outputs.current[kind] = sink;
    return () => {
      delete outputs.current[kind];
    };
  }, []);
  const send = useCallback((msg: WorkspaceInput) => {
    if (socket.current?.readyState !== WebSocket.OPEN) {
      setNotice(
        '연결 후 다시 시도해 주세요. 입력은 자동으로 다시 보내지 않습니다.',
      );
      return false;
    }
    if (msg.type === 'chat.send') {
      const text = redactText(msg.data.text);
      if (!text?.trim()) {
        setNotice('민감한 부분을 제외하고 질문을 입력해 주세요.');
        return false;
      }
      if (text !== msg.data.text) setNotice('민감한 부분을 가리고 보냈어요.');
      socket.current.send(
        JSON.stringify({ ...msg, data: { ...msg.data, text } }),
      );
    } else socket.current.send(JSON.stringify(msg));
    return true;
  }, []);
  const reconnect = useCallback(() => {
    setBlocked(false);
    setNotice('');
    setVersion((v) => v + 1);
  }, []);
  useEffect(() => {
    setCurrent(blank);
    setFiles([]);
    setOpened(null);
    setSaved(null);
    setWarnings([]);
  }, [id, generation]);
  useEffect(() => {
    if (!id || !available) return;
    const ticketPath = attemptPath(id, isTrial) + '/tickets';
    let stopped = false,
      timeout: ReturnType<typeof setTimeout> | undefined,
      backoff = 500,
      ws: WebSocket | undefined;
    let terminalFailure = false;
    let isRunning = false;
    const retry = () => {
      if (stopped || terminalFailure) return;
      timeout = setTimeout(() => void connect(), backoff);
      backoff = Math.min(6000, backoff * 2);
    };
    function receive(packet: unknown) {
      const { type } = base.parse(packet);
      switch (type) {
        case 'auth.ok':
          socket.current = ws ?? null;
          backoff = 500;

          setNotice('');
          break;
        case 'session.state': {
          const next = session.parse(packet);
          setCurrent(next);
          isRunning = next.state === 'RUNNING';
          setConnected(
            socket.current?.readyState === WebSocket.OPEN && navigator.onLine,
          );
          if (isRunning) send({ type: 'file.list' });
          break;
        }
        case 'cli.ready': {
          const { models } = z
            .object({ models: z.array(z.string()) })
            .parse(packet);
          setCurrent((c) => ({ ...c, models, loginReady: true }));
          break;
        }
        case 'cli.interrupted':
          setCurrent((c) => ({ ...c, interrupted: true, active: null }));
          break;
        case 'terminal.output': {
          const event = message
            .extend({ terminal: workspaceTerminal })
            .parse(packet);
          outputs.current[event.terminal]?.(event.text);
          break;
        }
        case 'terminal.opened':
        case 'terminal.exit': {
          const { terminal } = z
            .object({ terminal: workspaceTerminal })
            .parse(packet);
          setCurrent((c) => ({
            ...c,
            terminals:
              type === 'terminal.opened'
                ? [...new Set([...c.terminals, terminal])]
                : c.terminals.filter((t) => t !== terminal),
          }));
          break;
        }
        case 'chat.sync': {
          const data = dialogue.parse(packet);
          setCurrent((c) => ({ ...c, ...data }));
          break;
        }
        case 'chat.accepted': {
          const item = textPart.parse(packet);
          setCurrent((c) => ({
            ...c,
            active: item.requestId,
            interrupted: false,
            partial: '',
            progress: [],
            messages: [...c.messages, { role: 'user', ...item }],
          }));
          break;
        }
        case 'chat.delta': {
          const part = textPart.parse(packet);
          setCurrent((c) =>
            c.active !== part.requestId
              ? c
              : { ...c, partial: c.partial + part.text },
          );
          break;
        }
        case 'chat.done': {
          const { reason, requestId } = z
            .object({ reason: z.string(), requestId: z.string() })
            .parse(packet);
          setCurrent((c) => ({
            ...c,
            active: null,
            permissions: [],
            interrupted: reason === 'interrupted',
            partial: '',
            messages: c.partial
              ? [...c.messages, { role: 'agent', text: c.partial, requestId }]
              : c.messages,
          }));
          break;
        }
        case 'tool.request': {
          const item = permission.parse(packet);
          setCurrent((c) => ({ ...c, permissions: [...c.permissions, item] }));
          break;
        }
        case 'tool.resolved': {
          const { callId } = z.object({ callId: z.string() }).parse(packet);
          setCurrent((c) => ({
            ...c,
            permissions: c.permissions.filter((p) => p.callId !== callId),
          }));
          break;
        }
        case 'tool.progress': {
          const item = step.parse(packet);
          setCurrent((c) => ({
            ...c,
            progress: [
              ...c.progress.filter((p) => p.callId !== item.callId),
              item,
            ].slice(-20),
          }));
          break;
        }
        case 'staff.message': {
          const item = workspaceChatLine.parse(packet);
          setCurrent((c) => ({ ...c, staff: [...c.staff, item] }));
          break;
        }
        case 'file.changed':
          // 문제 파일은 시작하기 직전에 풀린다. 그때 목록을 요청하면 거절되고, 시작하면 어차피 새로 받는다.
          if (isRunning) send({ type: 'file.list' });
          break;
        case 'file.list': {
          const data = workspaceFileList.parse(packet);
          setFiles(data.files);
          setWarnings(data.warnings);
          break;
        }
        case 'storage':
          setWarnings(
            z.object({ warnings: z.array(z.string()) }).parse(packet).warnings,
          );
          break;
        case 'file.content':
          setOpened(
            workspaceFile.extend({ requestId: z.string() }).parse(packet),
          );
          break;
        case 'file.saved':
          setSaved(
            z.object({ path: z.string(), requestId: z.string() }).parse(packet),
          );
          break;
        case 'error': {
          const { code, retryable } = z
            .object({ code: z.string(), retryable: z.boolean() })
            .parse(packet);
          if (!retryable) {
            terminalFailure = true;
            setBlocked(true);
          }
          setNotice(
            isTrial && (code === 'AUTH' || code === 'LOGIN_REQUIRED')
              ? '체험 연결이 종료됐어요. 같은 브라우저에서 체험 기록을 확인해 주세요.'
              : (issues[code] ??
                  '요청을 완료하지 못했습니다. 작업 상태를 확인해 주세요.'),
          );
          break;
        }
      }
    }
    async function connect() {
      try {
        const ticket = await api(ticketPath, workspaceTicket, {});
        if (stopped) return;
        const endpoint = new URL(ticket.wsUrl);
        if (
          endpoint.host !== location.host ||
          (isTrial && endpoint.pathname !== '/ws/v1/attempts/' + id) ||
          endpoint.protocol !==
            (location.protocol === 'https:' ? 'wss:' : 'ws:')
        )
          throw new Error('origin');
        ws = new WebSocket(endpoint);
        const link = ws;
        link.onopen = () =>
          link.send(JSON.stringify({ type: 'auth', ticket: ticket.ticket }));
        link.onmessage = (event) => {
          if (stopped) return;
          try {
            const packet: unknown = JSON.parse(event.data);
            receive(packet);
            listener.current?.(packet);
          } catch {
            setNotice('작업 상태를 읽지 못했습니다. 다시 연결해 주세요.');
          }
        };
        link.onclose = (event) => {
          if (stopped) return;
          if (event.code === 4409) {
            terminalFailure = true;
            setBlocked(true);
            setNotice(issues.DUPLICATE);
          }
          socket.current = null;
          setConnected(false);
          retry();
        };
        link.onerror = () => link.close();
      } catch {
        if (!stopped) {
          setNotice('작업 환경에 다시 연결하고 있습니다.');
          retry();
        }
      }
    }
    const onHide = () => {
      stopped = true;
      clearTimeout(timeout);
      ws?.close(1000);
      socket.current = null;
    };
    const onShow = (event: PageTransitionEvent) => {
      if (event.persisted) setVersion((v) => v + 1);
    };
    const offline = () => {
      setConnected(false);
      ws?.close();
    };
    window.addEventListener('offline', offline);
    window.addEventListener('pagehide', onHide);
    window.addEventListener('pageshow', onShow);
    void connect();
    return () => {
      window.removeEventListener('offline', offline);
      window.removeEventListener('pagehide', onHide);
      window.removeEventListener('pageshow', onShow);
      onHide();
      setConnected(false);
    };
  }, [available, id, generation, version, send, isTrial]);
  return {
    current,
    connected,
    blocked,
    notice,
    setNotice,
    files,
    warnings,
    opened,
    setOpened,
    saved,
    attach,
    send,
    reconnect,
  };
}
