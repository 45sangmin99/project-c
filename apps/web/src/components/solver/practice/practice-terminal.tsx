'use client';
import { useEffect, useRef, useState } from 'react';
import type { WorkspaceProvider } from '@project-c/contracts';
import { loginUrl, studioAssistant } from './studio-session';
import type { ILinkProvider, Terminal } from '@xterm/xterm';
import type { PracticeLink, TerminalKind } from './use-practice-link';
import { Button } from '../../ui/button';
import '@xterm/xterm/css/xterm.css';

// 일반 텍스트로 표시된 긴 인증 주소도 PTY의 줄바꿈을 제거해 직접 연다.
function loginLinks(
  terminal: Terminal,
  openLogin: (event: MouseEvent, url: string) => void,
): ILinkProvider {
  return {
    provideLinks(row, reply) {
      const buffer = terminal.buffer.active;
      let first = row - 1;
      while (first > 0 && buffer.getLine(first)?.isWrapped) first--;
      let last = first;
      while (buffer.getLine(last + 1)?.isWrapped) last++;
      let text = '';
      for (let i = first; i <= last; i++)
        text += buffer.getLine(i)?.translateToString(i === last) ?? '';
      const point = (offset: number) => ({
        x: (offset % terminal.cols) + 1,
        y: first + Math.floor(offset / terminal.cols) + 1,
      });
      reply(
        Array.from(text.matchAll(/https:\/\/[^\s<>"']+/g), (match) => ({
          text: match[0],
          activate: openLogin,
          range: {
            start: point(match.index),
            end: point(match.index + match[0].length - 1),
          },
        })),
      );
    },
  };
}

interface Props {
  readonly link: PracticeLink;
  readonly kind: TerminalKind;
  readonly live: boolean;
  readonly autoLogin?: boolean;
  readonly provider?: WorkspaceProvider;
}
export function PracticeTerminal({
  link,
  kind,
  live,
  autoLogin = false,
  provider = 'antigravity',
}: Props) {
  const root = useRef<HTMLDivElement>(null);
  const login = kind === 'login';
  const agent = kind === 'agent';
  const name = studioAssistant(provider)?.name;
  const openType = login
    ? 'login.open'
    : agent
      ? 'agent.open'
      : 'terminal.open';
  const [ready, setReady] = useState(false);
  const [question, setQuestion] = useState('');
  const composer = useRef<HTMLTextAreaElement>(null);
  const [method, setMethod] = useState<'' | 'console' | 'sso'>('');
  const { send, attach, connected, setNotice } = link;
  const initial = useRef(link.current.shellTail);
  const active = link.current.terminals.includes(kind);
  const activeRef = useRef(false);
  const bounds = useRef({ cols: 92, rows: 24 });
  useEffect(() => {
    activeRef.current = active && connected;
    if (activeRef.current)
      send({
        type: 'terminal.resize',
        data: { terminal: kind, ...bounds.current },
      });
  }, [active, connected, send, kind, ready]);
  useEffect(() => {
    const node = root.current;
    if (!node) return;
    let cancelled = false;
    let dispose: (() => void) | undefined;
    async function mount(target: HTMLDivElement) {
      const [{ Terminal }, { FitAddon }] = await Promise.all([
        import('@xterm/xterm'),
        import('@xterm/addon-fit'),
      ]);
      if (cancelled) return;
      const openLogin = (_event: MouseEvent, url: string) => {
        const official = loginUrl(provider, url);
        if (official) window.open(official, '_blank', 'noopener,noreferrer');
      };
      const terminal = new Terminal({
        cursorBlink: true,
        theme: {
          background: '#17181c',
          foreground: '#f5f7ff',
          cursor: '#f5f7ff',
        },
        fontSize: 14,
        fontFamily: 'ui-monospace, monospace',
        scrollback: kind === 'login' ? 300 : 2000,
        allowProposedApi: false,
        linkHandler: {
          activate: kind === 'login' ? openLogin : () => undefined,
        },
      });
      if (kind === 'login')
        terminal.registerLinkProvider(loginLinks(terminal, openLogin));
      const addon = new FitAddon();
      terminal.loadAddon(addon);
      terminal.open(target);
      let focused = false;
      const detach = attach(kind, (value) => {
        terminal.write(value);
        if (!focused && kind !== 'bash' && target.clientWidth > 0) {
          focused = true;
          if (kind === 'agent') composer.current?.focus();
          else terminal.focus();
        }
      });
      if (kind === 'bash' && initial.current) terminal.write(initial.current);
      const resize = () => {
        if (target.clientWidth > 40 && target.clientHeight > 20) addon.fit();
      };
      const observer = new ResizeObserver(resize);
      observer.observe(target);
      const input = terminal.onData((text) =>
        send({ type: 'terminal.input', data: { terminal: kind, text } }),
      );
      const dimensions = terminal.onResize(({ cols, rows }) => {
        if (cols <= 1 || rows <= 1) return;
        bounds.current = {
          cols: Math.min(cols, 500),
          rows: Math.min(rows, 300),
        };
        if (activeRef.current)
          send({
            type: 'terminal.resize',
            data: { terminal: kind, ...bounds.current },
          });
      });
      resize();
      setReady(true);
      dispose = () => {
        observer.disconnect();
        detach();
        input.dispose();
        dimensions.dispose();
        terminal.dispose();
      };
    }
    void mount(node).catch(() =>
      setNotice('터미널을 불러오지 못했습니다. 다시 열어 주세요.'),
    );
    return () => {
      cancelled = true;
      dispose?.();
    };
  }, [attach, send, kind, setNotice, provider]);
  const requested = useRef(false);
  // 출력 수신기를 붙인 뒤 한 번만 시작한다. 재연결이나 인증 실패 때는 수동 재시도를 유지한다.
  useEffect(() => {
    if (
      !(agent || (login && autoLogin)) ||
      !ready ||
      !connected ||
      !live ||
      requested.current
    )
      return;
    requested.current = active || send({ type: openType });
  }, [autoLogin, login, agent, ready, connected, live, active, send, openType]);
  function submit() {
    const text = question.trim();
    if (!agent || !text || !active || !connected || !live) return;
    if (
      send({
        type: 'chat.send',
        requestId: crypto.randomUUID(),
        data: { text },
      })
    )
      setQuestion('');
  }
  function open() {
    if (login && provider === 'claude' && method)
      send({ type: 'login.open', data: { method } });
    else send({ type: openType });
    root.current?.querySelector('textarea')?.focus();
  }
  return (
    <section
      className="flex min-h-0 flex-1 flex-col bg-[#17181c] text-[#f5f7ff]"
      aria-label={
        login
          ? '개인 계정 로그인'
          : agent
            ? name + ' 작업 터미널'
            : 'Bash 터미널'
      }
    >
      <div className="flex flex-wrap items-center gap-3 border-b border-[#ffffff28] px-4 py-2 text-sm">
        <strong>
          {login
            ? name + ' 로그인'
            : agent
              ? (link.current.model ?? name)
              : 'Bash'}
        </strong>
        <span
          className={
            login ? 'text-[#c9cedc] @max-[560px]:hidden' : 'text-[#c9cedc]'
          }
        >
          {login
            ? provider === 'codex'
              ? '기기 코드는 공식 페이지에 입력하세요.'
              : '공식 링크에서 승인한 뒤 이곳에 코드를 붙여 넣으세요.'
            : '/workspace'}
        </span>
        {login && provider === 'claude' && (
          <select
            aria-label="Claude Code 로그인 방식"
            className="rounded border border-[#ffffff40] bg-[#17181c] px-2 py-1"
            value={method}
            onChange={(event) => {
              const value = event.target.value;
              if (value === 'console' || value === 'sso' || value === '')
                setMethod(value);
            }}
          >
            <option value="">Claude 계정</option>
            <option value="console">Claude Console</option>
            <option value="sso">조직 SSO</option>
          </select>
        )}
        <div className="ml-auto">
          {!login && active ? (
            <Button
              size="small"
              disabled={!connected || !live}
              onClick={() =>
                send({ type: agent ? 'agent.close' : 'terminal.close' })
              }
            >
              종료
            </Button>
          ) : (
            <Button
              size="small"
              disabled={!ready || !connected || !live}
              onClick={open}
            >
              {login
                ? active
                  ? '인증 다시 시작'
                  : '로그인 시작'
                : agent
                  ? 'CLI 다시 열기'
                  : '터미널 열기'}
            </Button>
          )}
        </div>
      </div>
      <div
        className="min-h-0 flex-1 overflow-hidden p-2"
        ref={root}
        inert={!active || !live || !connected}
      />
      {agent && (
        <form
          className="flex items-end gap-2 border-t border-[#ffffff28] p-3"
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
        >
          <textarea
            aria-label={name + ' 질문'}
            ref={composer}
            className="min-w-0 flex-1 resize-none rounded border border-[#ffffff40] bg-transparent px-3 py-2 text-sm placeholder:text-[#c9cedc] focus:border-white focus:outline-none"
            rows={2}
            maxLength={16000}
            autoComplete="off"
            spellCheck={false}
            placeholder={name + '에 질문하기 · 민감한 값은 자동으로 가려요'}
            value={question}
            disabled={!active || !connected || !live}
            onChange={(event) => setQuestion(event.target.value)}
            onKeyDown={(event) => {
              if (
                event.key === 'Enter' &&
                !event.shiftKey &&
                !event.nativeEvent.isComposing
              ) {
                event.preventDefault();
                submit();
              }
            }}
          />
          <Button
            type="submit"
            size="small"
            disabled={!question.trim() || !active || !live || !connected}
          >
            전송
          </Button>
        </form>
      )}
    </section>
  );
}
