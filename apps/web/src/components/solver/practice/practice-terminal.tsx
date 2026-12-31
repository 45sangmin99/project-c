'use client';
import { useEffect, useRef, useState } from 'react';
import type { ILinkProvider, Terminal } from '@xterm/xterm';
import type { PracticeLink, TerminalKind } from './use-practice-link';
import { Button } from '../../ui/button';
import '@xterm/xterm/css/xterm.css';

function openLogin(_event: MouseEvent, url: string): void {
  try {
    const login = new URL(url);
    if (
      login.protocol === 'https:' &&
      !login.username &&
      !login.password &&
      !login.port &&
      (login.hostname === 'accounts.google.com' ||
        login.hostname === 'antigravity.google' ||
        login.hostname.endsWith('.antigravity.google'))
    ) {
      window.open(login.href, '_blank', 'noopener,noreferrer');
    }
  } catch {
    /* 일반 터미널 링크는 열지 않는다. */
  }
}

// 일반 텍스트로 표시된 긴 인증 주소도 PTY의 줄바꿈을 제거해 직접 연다.
function loginLinks(terminal: Terminal): ILinkProvider {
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
}
export function PracticeTerminal({
  link,
  kind,
  live,
  autoLogin = false,
}: Props) {
  const root = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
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
  }, [active, connected, send, kind]);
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
      const terminal = new Terminal({
        cursorBlink: true,
        fontSize: 14,
        fontFamily: 'ui-monospace, monospace',
        scrollback: kind === 'login' ? 300 : 2000,
        allowProposedApi: false,
        linkHandler: {
          activate: kind === 'login' ? openLogin : () => undefined,
        },
      });
      if (kind === 'login') terminal.registerLinkProvider(loginLinks(terminal));
      const addon = new FitAddon();
      terminal.loadAddon(addon);
      terminal.open(target);
      const detach = attach(kind, (value) => {
        terminal.write(value);
        if (kind === 'login') terminal.focus();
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
  }, [attach, send, kind, setNotice]);
  const login = kind === 'login';
  const requested = useRef(false);
  // 출력 수신기를 붙인 뒤 한 번만 시작한다. 재연결이나 인증 실패 때는 수동 재시도를 유지한다.
  useEffect(() => {
    if (
      !autoLogin ||
      !login ||
      !ready ||
      !connected ||
      !live ||
      requested.current
    )
      return;
    requested.current = active || send({ type: 'login.open' });
  }, [autoLogin, login, ready, connected, live, active, send]);
  function open() {
    send({ type: login ? 'login.open' : 'terminal.open' });
    root.current?.querySelector('textarea')?.focus();
  }
  return (
    <section
      className="flex min-h-0 flex-1 flex-col bg-[#17181c] text-[#f5f7ff]"
      aria-label={login ? '개인 계정 로그인' : 'Bash 터미널'}
    >
      <div className="flex flex-wrap items-center gap-3 border-b border-[#ffffff28] px-4 py-2 text-sm">
        <strong>{login ? 'Antigravity 로그인' : 'Bash'}</strong>
        <span
          className={
            login ? 'text-[#c9cedc] @max-[560px]:hidden' : 'text-[#c9cedc]'
          }
        >
          {login
            ? '공식 링크에서 승인한 뒤 이곳에 코드를 붙여 넣으세요.'
            : '/workspace'}
        </span>
        <div className="ml-auto">
          {!login && active ? (
            <Button
              size="small"
              onClick={() => send({ type: 'terminal.close' })}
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
    </section>
  );
}
