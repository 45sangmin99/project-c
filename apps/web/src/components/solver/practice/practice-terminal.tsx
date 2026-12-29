'use client';
import { useEffect, useRef, useState } from 'react';
import type { PracticeLink } from './use-practice-link';
import { Button } from '../../ui/button';
import '@xterm/xterm/css/xterm.css';

interface Props {
  readonly link: PracticeLink;
  readonly live: boolean;
}
export function PracticeTerminal({ link, live }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  const { send, attach, connected, setNotice } = link;
  const initial = useRef(link.current.shellTail);
  const active = link.current.terminals.includes('bash');
  const activeRef = useRef(false);
  const bounds = useRef({ cols: 92, rows: 24 });
  useEffect(() => {
    activeRef.current = active && connected;
    if (activeRef.current)
      send({
        type: 'terminal.resize',
        data: { terminal: 'bash', ...bounds.current },
      });
  }, [active, connected, send]);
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
        scrollback: 2000,
        allowProposedApi: false,
        linkHandler: {
          activate: () => undefined,
        },
      });
      const addon = new FitAddon();
      terminal.loadAddon(addon);
      terminal.open(target);
      const detach = attach('bash', (value) => {
        terminal.write(value);
      });
      if (initial.current) terminal.write(initial.current);
      const resize = () => {
        if (target.clientWidth > 40 && target.clientHeight > 20) addon.fit();
      };
      const observer = new ResizeObserver(resize);
      observer.observe(target);
      const input = terminal.onData((text) =>
        send({ type: 'terminal.input', data: { terminal: 'bash', text } }),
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
            data: { terminal: 'bash', ...bounds.current },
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
  }, [attach, send, setNotice]);
  function open() {
    send({ type: 'terminal.open' });
    root.current?.querySelector('textarea')?.focus();
  }
  return (
    <section
      className="flex min-h-0 flex-1 flex-col bg-[#17181c] text-[#f5f7ff]"
      aria-label="Bash 터미널"
    >
      <div className="flex flex-wrap items-center gap-3 border-b border-[#ffffff28] px-4 py-2 text-sm">
        <strong>Bash</strong>
        <span className="text-[#c9cedc]">/workspace</span>
        <div className="ml-auto">
          {active ? (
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
              터미널 열기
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
