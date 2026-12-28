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
      <p className="mt-3 text-body">
        처음 한 번만 각 도구에서 본인 계정을 승인하세요. 다음 풀이에서도 개인
        환경의 로그인이 유지됩니다.
      </p>
      <ul className="mt-8 divide-y divide-line border-y border-line">
        {providers.map((provider) => (
          <li key={provider} className="flex flex-wrap items-center gap-3 py-5">
            <TerminalSquare size={20} aria-hidden />
            <h2 className="title-panel mr-auto">{labels[provider]}</h2>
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
