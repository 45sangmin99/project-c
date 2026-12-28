'use client';

import { useEffect, useRef, useState } from 'react';
import { labels, terminalSchema, type DesktopProvider } from '@/lib/desktop';
import { command } from './desktop-client';
import '@xterm/xterm/css/xterm.css';

export type TerminalSession = {
  owner: string;
  provider: DesktopProvider;
  problem: string;
  mode: 'chat' | 'login' | 'logout';
};

export function CliTerminal({
  session,
}: {
  readonly session: TerminalSession;
}) {
  const host = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState('연결 중');
  const { owner, provider, mode, problem } = session;
  useEffect(() => {
    const element = host.current;
    if (!element) return;
    let disposed = false;
    let cleanup: (() => void) | undefined;
    async function start(container: HTMLDivElement) {
      const [{ Terminal }, { FitAddon }] = await Promise.all([
        import('@xterm/xterm'),
        import('@xterm/addon-fit'),
      ]);
      if (disposed) return;
      const { url, ticket } = terminalSchema.parse(
        await command({
          action: 'terminal',
          owner,
          provider,
          mode,
          problem,
        }),
      );
      if (disposed) return;
      const terminal = new Terminal({
        cursorBlink: true,
        fontSize: 14,
        scrollback: 2000,
        fontFamily: 'ui-monospace, monospace',
        allowProposedApi: false,
        allowTransparency: false,
        linkHandler: { activate() {} },
      });
      const fit = new FitAddon();
      terminal.loadAddon(fit);
      terminal.open(container);
      fit.fit();
      const ws = new WebSocket(url);
      function size() {
        return {
          cols: Math.min(512, terminal.cols),
          rows: Math.min(256, terminal.rows),
        };
      }
      const observer = new ResizeObserver(() => {
        if (!container.clientWidth || !container.clientHeight) return;
        fit.fit();
        if (ws.readyState === WebSocket.OPEN)
          ws.send(JSON.stringify({ type: 'resize', ...size() }));
      });
      observer.observe(container);
      ws.onopen = () => {
        ws.send(JSON.stringify({ ticket, ...size() }));
        setStatus('실행 중');
        terminal.focus();
      };
      terminal.onData((data) => {
        if (ws.readyState === WebSocket.OPEN && data)
          ws.send(JSON.stringify({ type: 'input', data }));
      });
      ws.onmessage = (event) => {
        if (typeof event.data === 'string') terminal.write(event.data);
      };
      let expired = false;
      ws.onclose = (event) => {
        window.clearInterval(check);
        if (disposed || expired) return;
        setStatus(
          event.code === 1013
            ? '다른 터미널을 먼저 종료하세요'
            : event.code === 1000
              ? '종료됨'
              : '연결이 끊겼어요. 닫은 뒤 다시 실행하세요',
        );
      };
      async function checkSession() {
        if (disposed || ws.readyState !== WebSocket.OPEN) return;
        try {
          const renew = terminalSchema.parse(
            await command({
              action: 'terminal',
              owner,
              provider,
              mode,
              problem,
            }),
          );
          if (renew.url !== url) throw new Error('Workspace changed');
          if (!disposed && ws.readyState === WebSocket.OPEN)
            ws.send(JSON.stringify({ type: 'renew', ticket: renew.ticket }));
        } catch {
          if (disposed) return;
          expired = true;
          terminal.reset();
          ws.close();
          setStatus('접근 권한을 확인할 수 없습니다. 다시 로그인하세요.');
        }
      }
      const check = window.setInterval(checkSession, 20000);
      window.addEventListener('pagehide', dispose);
      function dispose() {
        disposed = true;
        window.removeEventListener('pagehide', dispose);
        window.clearInterval(check);
        observer.disconnect();
        ws.close();
        terminal.dispose();
      }
      cleanup = dispose;
    }
    void start(element).catch(() => {
      if (!disposed)
        setStatus('연결할 수 없어요. 개인 환경과 로그인을 확인하세요');
    });
    return () => {
      disposed = true;
      cleanup?.();
    };
  }, [owner, provider, mode, problem]);
  return (
    <div className="flex min-h-0 flex-1 flex-col bg-ink">
      <p className="text-caption bg-soft px-4 py-2 text-body" role="status">
        {labels[provider]} · {status}
      </p>
      <div className="min-h-0 flex-1 overflow-hidden p-2" ref={host} />
    </div>
  );
}
