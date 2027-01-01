import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { PracticeTerminal } from '../practice/practice-terminal';
import { nativeProvider, needsLogin } from '../practice/studio-session';
import {
  useConversation,
  useSession,
  useWork,
  useWorkTree,
} from './ade-context';
import { TextButton } from './buttons';
import { ChangeCount } from './diff-view';
import { sumChanges, treeName } from './git-state';
import { SessionBranchMenu, SessionTreeMenu } from './tree-menu';
import type { Turn } from './turns';
import { useAssistant } from './assistant-icon';
import { Composer } from './composer';
import { PermissionCard } from './permission-card';
import type { Session } from './sessions-state';
import { TurnJump } from './turn-jump';
import { TurnView } from './turn-view';

const BOTTOM_SLACK = 40;

export function SessionView({ id }: { readonly id: string }) {
  const { isBlocked } = useWork();
  const { link } = useConversation();
  const { provider } = useAssistant();
  const { current } = link;
  if (
    needsLogin(provider) &&
    !current.loginReady &&
    !nativeProvider(provider)
  ) {
    return (
      <PracticeTerminal
        kind="login"
        provider={provider ?? undefined}
        link={link}
        live={!isBlocked}
      />
    );
  }
  // Codex와 Claude Code는 공식 CLI 화면을 그대로 보여 준다. 요청은 그 아래 입력창으로 보낸다.
  if (nativeProvider(provider)) {
    return (
      <PracticeTerminal
        kind="agent"
        provider={provider ?? undefined}
        link={link}
        live={current.state === 'RUNNING' && !isBlocked}
      />
    );
  }
  return <Chat id={id} />;
}

const none: readonly never[] = [];

function Chat({ id }: { readonly id: string }) {
  const { problem } = useWork();
  const found = useSession(id);
  const turns = found?.turns ?? none;
  const permissions = found?.session.permissions ?? none;
  const {
    active = null,
    partial = '',
    works,
    retry = null,
  } = found?.session ?? {};
  const log = useRef<HTMLDivElement>(null);
  const isStuck = useRef(true);
  const [now, setNow] = useState<string | null>(null);

  /* 맨 아래를 보고 있을 때만 새 글을 따라 내려간다. */
  useLayoutEffect(() => {
    const node = log.current;
    if (node && isStuck.current) {
      node.scrollTop = node.scrollHeight;
    }
  }, [turns, partial, permissions, works]);

  const mark = useCallback(() => {
    const node = log.current;
    if (!node) {
      return;
    }
    const isBottom =
      node.scrollHeight - node.scrollTop - node.clientHeight < BOTTOM_SLACK;
    const line = node.getBoundingClientRect().top + node.clientHeight / 3;
    const shown = [...node.querySelectorAll<HTMLElement>('[data-turn]')];
    const passed = isBottom
      ? shown.at(-1)
      : (shown.findLast((item) => item.getBoundingClientRect().top <= line) ??
        shown.at(0));
    setNow(passed?.dataset.turn ?? null);
  }, []);
  useEffect(mark, [mark, turns]);

  function jump(key: string) {
    const node = log.current;
    const turn = [
      ...(node?.querySelectorAll<HTMLElement>('[data-turn]') ?? []),
    ].find((item) => item.dataset.turn === key);
    if (!node || !turn) {
      return;
    }
    isStuck.current = false;
    node.scrollTo({
      top:
        node.scrollTop +
        turn.getBoundingClientRect().top -
        node.getBoundingClientRect().top -
        20,
      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches
        ? 'auto'
        : 'smooth',
    });
  }

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      {found && <Place session={found.session} />}
      <div
        ref={log}
        role="log"
        tabIndex={0}
        aria-label="AI 작업 기록"
        onScroll={(event) => {
          const node = event.currentTarget;
          isStuck.current =
            node.scrollHeight - node.scrollTop - node.clientHeight <
            BOTTOM_SLACK;
          mark();
        }}
        className="min-h-0 flex-1 overflow-y-auto focus-visible:outline-offset-[-3px]"
      >
        {turns.length ? (
          <div className="mx-auto grid w-full max-w-180 grid-cols-[minmax(0,1fr)] gap-10 px-6 pt-5 pb-8 lg:pl-11">
            {turns.map((turn, index) => (
              <TurnView
                movedTo={movedTo(works, turns, index)}
                key={turn.key}
                session={id}
                turn={turn}
                work={turn.requestId ? works?.[turn.requestId] : undefined}
                isActive={active !== null && turn.requestId === active}
                isBusy={active !== null}
                partial={turn.requestId === active ? partial : ''}
                retry={turn.requestId === active ? retry : null}
                hasDivider={
                  turn.isRestored && turns.at(index + 1)?.isRestored !== true
                }
              />
            ))}
            {permissions.map((permission) => (
              <PermissionCard key={permission.callId} permission={permission} />
            ))}
            {found?.session.isInterrupted && !active && (
              <Interrupted session={found.session} />
            )}
          </div>
        ) : (
          <div className="grid h-full place-content-center gap-1 p-6 text-center">
            <h2 className="text-(length:--ade-title) font-bold text-(--ade-ink)">
              무엇부터 할까요?
            </h2>
            <p className="text-(--ade-muted)">
              {problem.title}의 파일을 함께 읽고, 고치고, 실행해 볼 수 있습니다.
            </p>
          </div>
        )}
      </div>
      <TurnJump turns={turns} now={now} onJump={jump} />
      <Composer
        session={id}
        onSend={() => {
          isStuck.current = true;
        }}
      />
    </div>
  );
}

/** 앞 요청과 다른 워크트리나 브랜치에서 한 요청이면 그 이름을 돌려준다. */
function movedTo(
  works: Session['works'] | undefined,
  turns: readonly Turn[],
  index: number,
): string | undefined {
  const placeOf = (turn: Turn | undefined) => {
    const work = turn?.requestId ? works?.[turn.requestId] : undefined;
    return work?.tree
      ? `${treeName(work.tree)}, ${work.branch ?? '브랜치 없음'}`
      : undefined;
  };
  const place = placeOf(turns[index]);
  const before = placeOf(
    turns.slice(0, index).findLast((turn) => placeOf(turn) !== undefined),
  );
  return place && before && place !== before ? place : undefined;
}

/** 탭 바로 아래 줄. 이 세션이 일하는 워크트리와 브랜치를 보이고 바꾼다. */
function Place({ session }: { readonly session: Session }) {
  const { git, showRight, can } = useWork();
  const tree = useWorkTree(session.tree);
  if (!git.state || !can('sessions')) {
    return null;
  }
  const changes = tree?.changes ?? [];
  return (
    <div className="flex h-8.5 shrink-0 items-center gap-1 border-b border-(--ade-line) px-2 text-(--ade-muted)">
      <SessionTreeMenu session={session} />
      <SessionBranchMenu session={session} />
      <span className="flex-1" />
      {changes.length > 0 && (
        <TextButton
          aria-label="변경 보기"
          data-tip="변경 보기"
          onClick={() => showRight('changes')}
        >
          <ChangeCount {...sumChanges(changes)} />
        </TextButton>
      )}
    </div>
  );
}

function Interrupted({ session }: { readonly session: Session }) {
  const { send, isBlocked } = useWork();
  const { link } = useConversation();
  const last = session.messages.findLast((line) => line.role === 'user');
  const canRetry = !needsLogin(link.current.provider ?? null);
  return (
    <p role="status" className="text-(length:--ade-m) text-(--ade-muted)">
      작업이 중단됐습니다. 필요한 작업만 다시 요청해 주세요.
      {canRetry && last?.requestId && (
        <button
          type="button"
          disabled={isBlocked}
          className="ml-2 text-(--ade-blue) hover:underline"
          onClick={() =>
            send({
              type: 'chat.send',
              requestId: crypto.randomUUID(),
              data: {
                text: last.text,
                retryOf: last.requestId,
                ...(session.id === 'main' ? {} : { session: session.id }),
              },
            })
          }
        >
          이전 요청 다시 보내기
        </button>
      )}
    </p>
  );
}
