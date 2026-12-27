import { labels, type DesktopProvider } from '@/lib/desktop';
import { Button, ButtonLink } from '../ui/button';
import { CliTerminal, type TerminalSession } from './cli-terminal';

export type RemoteControls = {
  providers: DesktopProvider[];
  session: TerminalSession | null;
  resume: boolean;
  start: (provider: DesktopProvider) => void;
  stop: () => void;
  sync: () => void;
};

export function RemoteWindow({
  app,
  remote,
}: {
  readonly app: 'codex' | 'claude';
  readonly remote: RemoteControls;
}) {
  const { providers, session, resume, start, stop, sync } = remote;
  const options = providers.filter(
    (provider) =>
      provider === app || (app === 'codex' && provider === 'antigravity'),
  );
  const active = session && options.includes(session.provider);
  return (
    <div className="flex h-full min-h-0 flex-col bg-surface text-ink">
      {session && active ? (
        <>
          <div className="flex flex-wrap items-center justify-end gap-2 p-2">
            <Button size="small" onClick={stop}>
              터미널 종료
            </Button>
            <Button size="small" variant="primary" onClick={sync}>
              종료하고 파일 반영
            </Button>
          </div>
          <CliTerminal session={session} />
        </>
      ) : (
        <div className="m-auto max-w-[410px] px-6 py-5">
          <h2 className="title-panel">개인 작업 환경</h2>
          <p className="text-cell mt-2 text-body">
            {session
              ? labels[session.provider] + ' 터미널을 먼저 종료하세요.'
              : !options.length
                ? '이 도구는 개인 환경에 설치되어 있지 않습니다.'
                : resume
                  ? '저장된 원격 파일로 이어서 작업하거나 편집기에 변경 사항을 반영하세요.'
                  : '현재 파일로 시작합니다. CLI가 개인 홈과 작업 파일에 접근하므로 실행할 명령을 확인하세요.'}
          </p>
          {!session && (
            <div className="mt-4 flex flex-wrap gap-2">
              {options.map((provider) => (
                <Button
                  key={provider}
                  variant="primary"
                  onClick={() => start(provider)}
                >
                  {labels[provider]} {resume ? '이어하기' : '시작'}
                </Button>
              ))}
              {resume && <Button onClick={sync}>파일 반영</Button>}
              <ButtonLink
                href="/connections"
                target="_blank"
                rel="noopener noreferrer"
              >
                계정 연결
              </ButtonLink>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
