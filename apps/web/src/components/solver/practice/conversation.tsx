'use client';
import { useEffect, useRef, useState } from 'react';
import { ArrowUp, Square } from 'lucide-react';
import type { WorkspaceChatLine, WorkspaceStatus } from '@project-c/contracts';
import { AppIcon, Avatar } from '../desktop-art';
import { getContactReply, getContacts } from '../solver';
import { Button } from '../../ui/button';
import { PracticeTerminal } from './practice-terminal';
import type { PracticeLink } from './use-practice-link';

interface AgentProps {
  readonly link: PracticeLink;
  readonly attempt: WorkspaceStatus;
  readonly model: string;
  readonly onModel: (value: string) => void;
  readonly onStart: () => void;
  readonly disabled: boolean;
}
export function AgentWindow({
  link,
  attempt,
  model,
  onModel,
  onStart,
  disabled,
}: AgentProps) {
  const { current, send, connected } = link;
  const login = !current.loginReady;
  const ready = attempt.state === 'READY';
  if (login) {
    return (
      <>
        <div className="border-b border-divider bg-(--paper) p-5">
          <h2 className="title-dialog">개인 Google 계정으로 연결하세요</h2>
          <p className="text-cell mt-2">
            로그인 시작을 누르고 Google에서 받은 코드를 아래 로그인 터미널에만
            붙여 넣으세요. 로그인 터미널은 풀이 기록에 저장하지 않습니다. AI
            사용량은 본인 계정에서 차감됩니다.
          </p>
        </div>
        <PracticeTerminal kind="login" link={link} live={!disabled} />
      </>
    );
  }
  if (!ready) return <Dialogue link={link} />;
  return (
    <section className="flex min-h-0 flex-1 flex-col justify-center overflow-auto bg-(--paper) px-6 py-5">
      <div className="mx-auto w-full max-w-md">
        <h2 className="title-dialog">Antigravity에 연결됐어요</h2>
        <p className="text-reading mt-3">
          {attempt.model
            ? '이전과 같은 모델로 작업을 이어갑니다.'
            : '시작하면 문제 자료가 열리고 풀이 시간이 흐릅니다. 시작 후에는 모델을 바꿀 수 없어요.'}
        </p>
        <label className="label-field mt-6 grid gap-2">
          사용할 모델
          <select
            className="min-h-control rounded-control border border-divider bg-(--paper) px-3 text-ink"
            disabled={!!attempt.model || !connected}
            value={model}
            onChange={(event) => onModel(event.target.value)}
          >
            {!current.models.length && (
              <option value="">사용 가능한 모델이 없습니다</option>
            )}
            {current.models.map((name) => (
              <option value={name} key={name}>
                {name}
              </option>
            ))}
          </select>
        </label>
        {(!current.models.length || !current.models.includes(model)) && (
          <p className="text-cell mt-2" role="status">
            공식 CLI에서 모델을 확인할 수 없습니다. 계정 연결을 확인해 주세요.
          </p>
        )}
        <div className="mt-6 flex flex-wrap items-center gap-2">
          <Button
            variant="primary"
            onClick={onStart}
            disabled={disabled || !connected || !current.models.includes(model)}
          >
            {attempt.model ? '풀이 재개' : '문제 시작'}
          </Button>
          <Button
            variant="subtle"
            onClick={() => send({ type: 'login.logout' })}
          >
            로그아웃
          </Button>
        </div>
      </div>
    </section>
  );
}

interface Staff {
  readonly client: string;
  readonly request: string;
}
interface DialogueProps {
  readonly link: PracticeLink;
  readonly staff?: Staff;
}
function Line({
  line,
  client,
}: {
  readonly line: WorkspaceChatLine;
  readonly client: string;
}) {
  const mine = line.role === 'user' || line.role === 'me';
  return (
    <article className="flex items-start gap-3 py-3">
      <span className="shrink-0">
        {line.role === 'agent' ? (
          <AppIcon app="antigravity" size={26} />
        ) : (
          <Avatar me={mine} size={28} />
        )}
      </span>
      <div className="min-w-0">
        <strong className="label-button">
          {mine ? '나' : line.role === 'agent' ? 'Antigravity' : client}
        </strong>
        <p className="text-reading mt-1 whitespace-pre-wrap break-words">
          {line.text}
        </p>
      </div>
    </article>
  );
}
export function Dialogue({ link, staff }: DialogueProps) {
  const [draft, setDraft] = useState('');
  const area = useRef<HTMLDivElement>(null);
  const { current: c, send, connected } = link;
  const lines = staff ? c.staff : c.messages;
  const previous = c.history.filter((line) =>
    staff
      ? line.role === 'me' || line.role === 'staff'
      : line.role === 'agent' || line.role === 'user',
  );
  const active = staff ? null : c.active;
  const client = staff?.client ?? '담당자';
  useEffect(() => {
    const node = area.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, [
    lines.length,
    c.partial,
    c.permissions.length,
    c.progress,
    staff?.client,
  ]);
  function submit() {
    const text = draft.trim();
    if (!text || active || !connected) return;
    const sent = staff
      ? send({
          type: 'staff.send',
          data: { text, reply: getContactReply(getContacts(staff)[0], text) },
        })
      : send({
          type: 'chat.send',
          requestId: crypto.randomUUID(),
          data: { text },
        });
    if (sent) setDraft('');
  }
  return (
    <div className="flex min-h-0 flex-1 flex-col bg-(--paper) text-[color:light-dark(var(--ink),var(--on-fill))]">
      {!staff && (
        <header className="flex items-center justify-between gap-2 border-b border-line px-4 py-2">
          <span className="text-cell truncate">{c.model}</span>
          <Button
            size="small"
            variant="subtle"
            disabled={!connected || !!active}
            onClick={() => send({ type: 'login.logout' })}
          >
            로그아웃
          </Button>
        </header>
      )}
      <div
        className="min-h-0 flex-1 overflow-auto px-5 py-4"
        ref={area}
        role="log"
        aria-label={client + ' 대화'}
      >
        {staff && (
          <Line line={{ role: 'staff', text: staff.request }} client={client} />
        )}
        {!staff && !previous.length && !lines.length && !active && (
          <p className="text-reading py-4">
            작업 폴더의 파일을 함께 확인하거나, 만들고 싶은 결과물을 설명해
            주세요.
          </p>
        )}
        {!!previous.length && (
          <>
            {previous.map((line, i) => (
              <Line key={i} line={line} client={client} />
            ))}
            <p className="text-caption my-3 border-t border-divider pt-3">
              여기까지가 복구한 이전 대화입니다.
            </p>
          </>
        )}
        {lines.map((line, i) => (
          <Line key={i} line={line} client={client} />
        ))}
        {!staff && (
          <>
            {!!c.progress.length && (
              <div className="text-cell my-2 grid gap-2">
                {c.progress.map((item) => (
                  <p key={item.callId} className="break-words">
                    {item.summary} · {item.status}
                  </p>
                ))}
              </div>
            )}
            {active && (
              <Line
                client={client}
                line={{ role: 'agent', text: c.partial || '작업 중…' }}
              />
            )}
            {c.permissions.map((item) => (
              <section
                key={item.callId}
                className="my-3 rounded-panel border border-divider p-4"
              >
                <p className="text-reading break-words">{item.summary}</p>
                <div className="mt-3 flex gap-2">
                  <Button
                    size="small"
                    variant="primary"
                    onClick={() =>
                      send({
                        type: 'tool.decision',
                        data: { callId: item.callId, allow: true },
                      })
                    }
                  >
                    한 번 허용
                  </Button>
                  <Button
                    size="small"
                    onClick={() =>
                      send({
                        type: 'tool.decision',
                        data: { callId: item.callId, allow: false },
                      })
                    }
                  >
                    거절
                  </Button>
                </div>
              </section>
            ))}
            {c.interrupted && (
              <p role="status" className="text-cell mt-3">
                이전 작업이 중단됐습니다. 필요한 작업만 다시 요청해 주세요.
              </p>
            )}
          </>
        )}
      </div>
      <form
        className="mx-4 mb-4 flex items-end gap-2 rounded-panel border border-divider p-3 focus-within:border-current"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <textarea
          aria-label={staff ? '담당자에게 질문' : 'Antigravity에 요청'}
          rows={2}
          maxLength={staff ? 8000 : 64000}
          className="text-reading max-h-40 min-w-0 flex-1 resize-y bg-transparent text-inherit outline-none placeholder:text-(color:--sub)"
          placeholder={staff ? '문제에 관해 질문하기' : '작업 요청하기'}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (
              e.key === 'Enter' &&
              !e.shiftKey &&
              !e.nativeEvent.isComposing
            ) {
              e.preventDefault();
              submit();
            }
          }}
        />
        {active ? (
          <Button
            size="small"
            onClick={() => send({ type: 'chat.cancel', requestId: active })}
          >
            <Square size={14} />
            중단
          </Button>
        ) : (
          <Button
            variant="primary"
            size="small"
            type="submit"
            disabled={!draft.trim() || !connected}
          >
            <ArrowUp size={16} />
            전송
          </Button>
        )}
      </form>
    </div>
  );
}
