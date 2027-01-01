'use client';

import { useState } from 'react';
import { TerminalSquare } from 'lucide-react';
import { labels, type DesktopProvider } from '@/lib/desktop';
import { CliTerminal, type TerminalSession } from '../solver/cli-terminal';
import { Button } from '../ui/button';

export function AiConnections({
  owner,
  providers,
}: {
  readonly owner: string;
  readonly providers: DesktopProvider[];
}) {
  const [session, setSession] = useState<TerminalSession | null>(null);
  return (
    <>
      <ul className="divide-y divide-line rounded-panel border border-line bg-surface px-6 shadow-(--panel-shadow) max-md:px-4">
        {providers.map((provider) => (
          <li
            key={provider}
            className="grid grid-cols-[1fr_auto_auto] items-center gap-3 py-5 max-md:grid-cols-2"
          >
            <h2 className="title-panel flex items-center gap-3 max-md:col-span-full">
              <span className="grid size-10 place-items-center rounded-control bg-(--accent-soft) text-(--accent-ink)">
                <TerminalSquare size={20} aria-hidden />
              </span>
              {labels[provider]}
            </h2>
            <Button
              disabled={!!session}
              onClick={() =>
                setSession({
                  owner,
                  provider,
                  mode: 'logout',
                  problem: 'account',
                })
              }
            >
              연결 해제
            </Button>
            <Button
              disabled={!!session}
              variant="primary"
              onClick={() =>
                setSession({
                  owner,
                  provider,
                  mode: 'login',
                  problem: 'account',
                })
              }
            >
              계정 연결
            </Button>
          </li>
        ))}
      </ul>
      <p className="text-cell mt-4 text-muted">
        처음 한 번만 각 도구에서 본인 계정을 승인하세요. 다음 풀이에서도 개인
        환경의 로그인이 유지됩니다.
      </p>
      {session && (
        <section className="mt-6">
          <div className="mb-3 flex items-center justify-between gap-3">
            <p className="text-caption text-muted">
              공식 도구의 안내를 따르세요. 인증 코드는 다른 사람과 공유하지
              마세요.
            </p>
            <Button size="small" onClick={() => setSession(null)}>
              닫기
            </Button>
          </div>
          <div className="flex h-[420px] overflow-hidden rounded-panel">
            <CliTerminal session={session} />
          </div>
        </section>
      )}
    </>
  );
}
