import type { WorkspaceInput } from '@project-c/contracts';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { z } from 'zod';
import type { Theme } from './settings';
import { TerminalHost } from './terminal-host';

export interface Shell {
  readonly id: string;
  readonly name: string;
  readonly tree: string;
  readonly isOpen: boolean;
  /** 실행 중인 명령. 가려야 하는 명령은 빈 글자이고, 쉬고 있으면 null이다. */
  readonly command: string | null;
}
export interface Shells {
  readonly items: readonly Shell[];
  readonly find: (id: string) => Shell | undefined;
  readonly host: (id: string) => TerminalHost;
  /** 새 터미널을 열고 번호를 돌려준다. */
  readonly open: (tree?: string) => string;
  readonly reopen: (id: string) => void;
  /** 명령을 실행한다. 방금 연 터미널이면 준비될 때까지 기다린다. */
  readonly run: (id: string, command: string) => void;
  readonly interrupt: (id: string) => void;
  readonly close: (id: string) => void;
}

/** 터미널을 하나만 주는 예전 실행 이미지에서 쓰는 번호 */
const ONLY = 'bash';
const shellSchema = z.object({
  id: z.string(),
  tree: z.string().default('main'),
  isOpen: z.boolean(),
  tail: z.string(),
  command: z.string().nullable(),
});
const packetSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('session.state'),
    shells: z.array(shellSchema).optional(),
    terminals: z.array(z.string()),
    shellTail: z.string(),
  }),
  z.object({
    type: z.enum(['shell.output', 'terminal.output']),
    id: z.string().optional(),
    terminal: z.string().optional(),
    text: z.string(),
  }),
  z.object({
    type: z.enum(['shell.opened', 'terminal.opened']),
    id: z.string().optional(),
    terminal: z.string().optional(),
  }),
  z.object({
    type: z.enum(['shell.exit', 'terminal.exit']),
    id: z.string().optional(),
    terminal: z.string().optional(),
  }),
  z.object({
    type: z.enum(['shell.running', 'terminal.running']),
    id: z.string().optional(),
    terminal: z.string().optional(),
    command: z.string().nullable(),
  }),
]);

function nameNext(shells: readonly Shell[]): string {
  let number = 1;
  const taken = (name: string) => shells.some((shell) => shell.name === name);
  while (taken(number === 1 ? '터미널' : `터미널 ${number}`)) {
    number++;
  }
  return number === 1 ? '터미널' : `터미널 ${number}`;
}

export function useShells({
  send,
  hasMany,
  theme,
  scale,
}: {
  readonly send: (message: WorkspaceInput) => boolean;
  readonly hasMany: boolean;
  readonly theme: Theme;
  readonly scale: number;
}): Shells & { readonly receive: (packet: unknown) => void } {
  const [items, setItems] = useState<readonly Shell[]>([]);
  const hosts = useRef(new Map<string, TerminalHost>());
  /** 출력을 처음부터 받고 있거나 마지막 출력을 이미 보인 터미널 */
  const primed = useRef(new Set<string>());
  const look = useRef({ theme, scale });

  const host = useCallback(
    (id: string): TerminalHost => {
      const known = hosts.current.get(id);
      if (known) {
        return known;
      }
      const created = new TerminalHost({
        input: (text) =>
          send(
            id === ONLY
              ? { type: 'terminal.input', data: { terminal: ONLY, text } }
              : { type: 'shell.input', data: { id, text } },
          ),
        resize: (size) =>
          send(
            id === ONLY
              ? { type: 'terminal.resize', data: { terminal: ONLY, ...size } }
              : { type: 'shell.resize', data: { id, ...size } },
          ),
      });
      created.setLook(look.current.theme, look.current.scale);
      hosts.current.set(id, created);
      return created;
    },
    [send],
  );
  useEffect(() => {
    look.current = { theme, scale };
    for (const item of hosts.current.values()) {
      item.setLook(theme, scale);
    }
  }, [theme, scale]);
  useEffect(() => {
    const all = hosts.current;
    return () => {
      for (const item of all.values()) {
        item.dispose();
      }
      all.clear();
    };
  }, []);

  const input = useCallback(
    (id: string, text: string) =>
      send(
        id === ONLY
          ? { type: 'terminal.input', data: { terminal: ONLY, text } }
          : { type: 'shell.input', data: { id, text } },
      ),
    [send],
  );
  /** 새 터미널에서 실행할 명령. 셸이 준비되어 첫 글을 보낸 뒤에 넣어야 두 번 찍히지 않는다. */
  const queued = useRef(new Map<string, string>());

  const change = useCallback(
    (id: string, next: Partial<Shell>) =>
      setItems((current) =>
        current.map((shell) =>
          shell.id === id ? { ...shell, ...next } : shell,
        ),
      ),
    [],
  );

  const receive = useCallback(
    (packet: unknown) => {
      const parsed = packetSchema.safeParse(packet);
      if (!parsed.success) {
        return;
      }
      const event = parsed.data;
      if (event.type === 'session.state') {
        const listed =
          event.shells ??
          (event.terminals.includes(ONLY)
            ? [
                {
                  id: ONLY,
                  tree: 'main',
                  isOpen: true,
                  tail: event.shellTail,
                  command: null,
                },
              ]
            : []);
        for (const { id, tail, isOpen } of listed) {
          // 새로고침한 뒤에는 서버가 들고 있던 마지막 출력을 한 번 보인다.
          if (!primed.current.has(id)) {
            primed.current.add(id);
            host(id).write(tail);
          }
          host(id).setOpen(isOpen);
        }
        setItems((current) =>
          listed.reduce<readonly Shell[]>(
            (shells, { id, tree, isOpen, command }) => {
              const name =
                current.find((shell) => shell.id === id)?.name ??
                nameNext([...current, ...shells]);
              return [...shells, { id, name, tree, isOpen, command }];
            },
            [],
          ),
        );
        return;
      }
      const id = event.id ?? event.terminal;
      if (!id || (event.type.startsWith('terminal.') && id !== ONLY)) {
        return;
      }
      if ('text' in event) {
        host(id).write(event.text);
        const text = queued.current.get(id);
        if (text !== undefined) {
          queued.current.delete(id);
          input(id, text);
        }
      } else if ('command' in event) {
        change(id, { command: event.command });
      } else {
        const isOpen = event.type.endsWith('.opened');
        host(id).setOpen(isOpen);
        change(id, isOpen ? { isOpen } : { isOpen, command: null });
      }
    },
    [host, change, input],
  );

  return useMemo(
    () => ({
      items,
      find: (id) => items.find((shell) => shell.id === id),
      host,
      receive,
      open(tree = 'main') {
        const id = hasMany ? crypto.randomUUID() : ONLY;
        primed.current.add(id);
        setItems((current) =>
          current.some((shell) => shell.id === id)
            ? current
            : [
                ...current,
                {
                  id,
                  name: nameNext(current),
                  tree,
                  isOpen: false,
                  command: null,
                },
              ],
        );
        send(
          id === ONLY
            ? { type: 'terminal.open' }
            : { type: 'shell.open', data: { id, tree } },
        );
        return id;
      },
      reopen(id) {
        host(id).reset();
        send(
          id === ONLY
            ? { type: 'terminal.open' }
            : { type: 'shell.open', data: { id } },
        );
      },
      run(id, command) {
        const text = command + '\n';
        if (items.some((shell) => shell.id === id && shell.isOpen)) {
          input(id, text);
        } else {
          queued.current.set(id, text);
        }
      },
      interrupt(id) {
        input(id, '\x03');
      },
      close(id) {
        send(
          id === ONLY
            ? { type: 'terminal.close' }
            : { type: 'shell.close', data: { id } },
        );
        setItems((current) => current.filter((shell) => shell.id !== id));
        hosts.current.get(id)?.dispose();
        hosts.current.delete(id);
      },
    }),
    [items, host, receive, send, input, hasMany],
  );
}
