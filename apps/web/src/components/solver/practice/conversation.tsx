'use client';
import { useEffect, useRef, useState } from 'react';
import {
  ArrowUp,
  ArrowUpRight,
  AtSign,
  BookOpenText,
  Paperclip,
  Square,
  X,
} from 'lucide-react';
import type { WorkspaceChatLine, WorkspaceStatus } from '@project-c/contracts';
import { AppIcon, Avatar } from '../desktop-art';
import { getContacts } from '../solver';
import { Button } from '../../ui/button';
import { SlackPane } from '../conversations';
import { PaperIcon } from '../mac-desktop/paper-icon';
import type { SidebarState } from '../mac-desktop/app-frame';
import type { Windows } from '../mac-desktop/use-windows';
import { PracticeOrca, type WorkFiles } from './practice-orca';
import desktop from '../desktop.module.css';
import styles from '../studio.module.css';
import { PracticeTerminal } from './practice-terminal';
import type { PracticeLink } from './use-practice-link';

interface AgentProps {
  readonly link: PracticeLink;
  readonly windows: Windows;
  readonly work: WorkFiles;
  readonly request: string;
  readonly attempt: WorkspaceStatus;
  readonly model: string;
  readonly onModel: (value: string) => void;
  readonly onStart: () => void;
  readonly disabled: boolean;
}
export function AgentWindow({
  link,
  windows,
  work,
  request,
  attempt,
  model,
  onModel,
  onStart,
  disabled,
}: AgentProps) {
  const { current, send, connected } = link;
  const [attachment, setAttachment] = useState('');
  const login = !current.loginReady;
  const ready = attempt.state === 'READY';
  if (login) {
    return (
      <>
        <div className="border-b border-divider bg-(--paper) p-5">
          <h2 className="title-dialog [color:var(--text)]">
            개인 Google 계정으로 연결하세요
          </h2>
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
  if (!ready)
    return (
      <PracticeOrca
        windows={windows}
        work={work}
        onAttach={() => setAttachment(work.draft.path)}
      >
        <AgentChat
          {...{ link, windows, work, request, attachment, setAttachment }}
        />
      </PracticeOrca>
    );
  return (
    <section className="flex min-h-0 flex-1 flex-col justify-center overflow-auto bg-(--paper) px-6 py-5">
      <div className="mx-auto w-full max-w-md">
        <h2 className="title-dialog [color:var(--text)]">
          Antigravity에 연결됐어요
        </h2>
        <p className="text-reading mt-3">
          {attempt.model
            ? '이전과 같은 모델로 작업을 이어갑니다.'
            : '시작하면 문제 자료가 열리고 풀이 시간이 흐릅니다. 시작 후에는 모델을 바꿀 수 없어요.'}
        </p>
        <label className="label-field mt-6 grid gap-2 [color:var(--text)]">
          사용할 모델
          <select
            className="min-h-control rounded-control border border-(--edge) bg-(--paper) px-3 [color:var(--text)]"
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
type StaffProps = SidebarState & {
  readonly link: PracticeLink;
  readonly staff: Staff;
  readonly statement?: string;
  readonly openFile: (name: string) => void;
};

export function StaffWindow({
  link,
  staff,
  statement,
  openFile,
  ...sidebar
}: StaffProps) {
  const { current, connected, send } = link;
  const [draft, setDraft] = useState('');
  const [archive, setArchive] = useState(false);
  const area = useRef<HTMLDivElement>(null);
  const contact = {
    ...getContacts(staff)[0],
    person: '과제 안내',
    role: staff.client,
    suggestion: '과제의 목표는 무엇인가요?',
  };
  const [materials, setMaterials] = useState(false);
  const previous = current.history.filter(
    (line) => line.role === 'staff' || line.role === 'me',
  );
  const lines = [...previous, ...current.staff];
  useEffect(() => {
    const node = area.current;
    if (node) node.scrollTop = archive || materials ? 0 : node.scrollHeight;
  }, [lines.length, archive, materials]);

  function submit() {
    const text = draft.trim();
    if (!text || !connected) return;
    if (
      send({
        type: 'staff.send',
        data: { text },
      })
    ) {
      setDraft('');
      setArchive(false);
    }
  }

  return (
    <SlackPane
      {...sidebar}
      person={archive ? '대화 기록' : materials ? '문제 자료' : contact.person}
      messenger={{
        contacts: [
          contact,
          { ...contact, channel: '기획', person: '문제 자료' },
        ],
        onSelect: (name) => {
          setArchive(false);
          setMaterials(name === '문제 자료');
        },
      }}
      onArchive={() => setArchive((value) => !value)}
    >
      <div
        ref={area}
        role="log"
        aria-label="담당자 대화 내역"
        className={desktop.messages}
      >
        {materials && !archive ? (
          <div className={desktop.brief}>
            <Avatar />
            <div>
              <b>문제 자료</b> <small>{staff.client}</small>
              <p>작업 폴더에 있는 자료를 VS Code에서 열어 보세요.</p>
              <div className={desktop.links}>
                {link.files.map(({ path }) => (
                  <button
                    key={path}
                    className={desktop.material}
                    onClick={() => openFile(path)}
                  >
                    <PaperIcon />
                    {path}
                    <ArrowUpRight size={16} />
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : (
          !archive && (
            <div className={desktop.brief}>
              <Avatar />
              <div>
                <b>{contact.person}</b> <small>{contact.role}</small>
                <p>{contact.detail}</p>
                <p>공개된 문제 설명과 점검 항목을 참고하세요.</p>
                {statement && (
                  <div className={desktop.links}>
                    <button
                      className={desktop.material}
                      onClick={() => openFile(statement)}
                    >
                      <PaperIcon />
                      {statement}
                      <ArrowUpRight size={16} />
                    </button>
                    {!lines.length && (
                      <button
                        className={styles.suggestion}
                        onClick={() => setDraft(contact.suggestion)}
                      >
                        {contact.suggestion}
                        <ArrowUpRight size={16} />
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          )
        )}
        {archive && !lines.length && <p>아직 주고받은 메시지가 없습니다.</p>}
        {(!materials || archive) &&
          lines.map((line, index) => (
            <article key={index}>
              <div className={desktop.brief}>
                <Avatar me={line.role === 'me'} />
                <div>
                  <b>{line.role === 'me' ? '나' : contact.person}</b>
                  <p>{line.text}</p>
                </div>
              </div>
              {index + 1 === previous.length && (
                <p className="text-caption mb-3">
                  여기까지가 복구한 이전 대화입니다.
                </p>
              )}
            </article>
          ))}
      </div>
      <div className={desktop.reply + ' yl-composer'}>
        {archive || materials ? (
          <button
            className={styles.suggestion}
            onClick={() => {
              setArchive(false);
              setMaterials(false);
            }}
          >
            담당자와의 대화로 돌아가기
          </button>
        ) : (
          <>
            <textarea
              aria-label="담당자에게 질문"
              placeholder={contact.person + '에게 메시지 보내기'}
              rows={1}
              maxLength={8000}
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
            <button
              className={styles.send}
              aria-label="담당자에게 보내기"
              onClick={submit}
              disabled={!draft.trim() || !connected}
            >
              <ArrowUp size={18} />
            </button>
          </>
        )}
      </div>
    </SlackPane>
  );
}

function Line({ line }: { readonly line: WorkspaceChatLine }) {
  return line.role === 'user' ? (
    <article>
      <div className={styles.user + ' yl-question'}>{line.text}</div>
    </article>
  ) : (
    <article>
      <div className={styles.speaker}>
        <AppIcon app="antigravity" size={24} /> Antigravity
      </div>
      <p>{line.text}</p>
    </article>
  );
}

interface ChatProps {
  readonly link: PracticeLink;
  readonly windows: Windows;
  readonly work: WorkFiles;
  readonly request: string;
  readonly attachment: string;
  readonly setAttachment: (path: string) => void;
}
function AgentChat({
  link,
  windows,
  work,
  request,
  attachment,
  setAttachment,
}: ChatProps) {
  const [draft, setDraft] = useState('');
  const [picker, setPicker] = useState(false);
  const area = useRef<HTMLDivElement>(null);
  const { current: c, send, connected } = link;
  const previous = c.history.filter(
    (line) => line.role === 'agent' || line.role === 'user',
  );
  const { active, messages: lines } = c;
  useEffect(() => {
    const node = area.current;
    if (node && (lines.length || previous.length || active))
      node.scrollTop = node.scrollHeight;
  }, [
    lines.length,
    previous.length,
    active,
    c.partial,
    c.permissions.length,
    c.progress,
  ]);

  const text = (attachment ? '@' + attachment + '\n' : '') + draft.trim();
  const disabled = !draft.trim() || text.length > 64000 || !connected;
  function submit() {
    if (disabled || active) return;
    if (
      send({
        type: 'chat.send',
        requestId: crypto.randomUUID(),
        data: { text },
      })
    ) {
      setDraft('');
      setAttachment('');
      setPicker(false);
    }
  }

  return (
    <section
      data-prompt-pane
      className={
        styles.conversation +
        ' text-[color:light-dark(var(--ink),var(--on-fill))]'
      }
      aria-label="풀이 대화"
    >
      <div className={styles.sessionBar + ' yl-heading'}>
        <AppIcon app="antigravity" size={18} />
        <h2>Antigravity</h2>
        <span aria-hidden="true" />
        <button
          className="text-caption shrink-0"
          disabled={!connected || !!active}
          onClick={() => send({ type: 'login.logout' })}
        >
          로그아웃
        </button>
      </div>
      <div
        className={styles.log}
        ref={area}
        role="log"
        aria-label="Antigravity 대화"
      >
        {!previous.length && !lines.length && !active && (
          <article className={styles.welcome}>
            <span className={styles.brand + ' yl-art'}>
              <AppIcon app="orca" size={24} />
            </span>
            <p>{request}</p>
            <p>
              작업 폴더의 파일을 함께 확인하거나, 만들고 싶은 결과물을 설명해
              주세요.
            </p>
            {work.statement && (
              <div className={styles.shortcuts}>
                <button
                  onClick={() =>
                    work.statement && work.shared.onOpen(work.statement)
                  }
                >
                  <BookOpenText size={16} />
                  문제 설명
                </button>
              </div>
            )}
            <button
              className={styles.ask}
              onClick={() => windows.open('slack')}
            >
              @ 담당자에게 묻기 <ArrowUpRight size={16} />
            </button>
          </article>
        )}
        {previous.map((line, i) => (
          <Line key={i} line={line} />
        ))}
        {!!previous.length && (
          <p className="text-caption my-3 border-t border-divider pt-3">
            여기까지가 복구한 이전 대화입니다.
          </p>
        )}
        {lines.map((line, i) => (
          <Line key={i} line={line} />
        ))}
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
          <Line line={{ role: 'agent', text: c.partial || '작업 중…' }} />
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
      </div>
      <div className={styles.compose + ' yl-composer'}>
        {picker && (
          <div className={styles.picker} aria-label="파일 선택">
            {work.shared.files.map(({ name }) => (
              <button
                key={name}
                onClick={() => {
                  setAttachment(name);
                  setPicker(false);
                }}
              >
                <PaperIcon /> <span className="truncate">{name}</span>
              </button>
            ))}
            {!work.shared.files.length && <p>첨부할 파일이 없습니다.</p>}
          </div>
        )}
        {attachment && (
          <button
            className={styles.chip}
            aria-label="파일 경로 첨부 해제"
            onClick={() => setAttachment('')}
          >
            <Paperclip size={14} />
            <span className="truncate">{attachment}</span>
            <X size={14} />
          </button>
        )}
        <textarea
          aria-label="Antigravity에 요청"
          rows={1}
          maxLength={64000}
          placeholder="Antigravity에게 요청하기"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') setPicker(false);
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
        {text.length > 64000 && (
          <p role="alert">파일 경로를 포함해 64,000자까지 입력할 수 있어요.</p>
        )}
        <div className={styles.controls}>
          <button
            aria-label="파일 경로 첨부"
            title="파일 경로 첨부"
            aria-expanded={picker}
            onClick={() => setPicker(!picker)}
          >
            <Paperclip size={18} />
            <span>파일 첨부</span>
          </button>
          <button aria-label="담당자" onClick={() => windows.open('slack')}>
            <AtSign size={16} />
            <span>담당자</span>
          </button>
          <small className="min-w-0 truncate" title={c.model}>
            {c.model}
          </small>
          {active ? (
            <button
              className={styles.send}
              title="중단"
              aria-label="중단"
              onClick={() => send({ type: 'chat.cancel', requestId: active })}
            >
              <Square size={14} />
            </button>
          ) : (
            <button
              className={styles.send}
              aria-label="전송"
              disabled={disabled}
              onClick={submit}
            >
              <ArrowUp size={18} />
            </button>
          )}
        </div>
      </div>
    </section>
  );
}

export function UnavailableAgent({
  app,
  open,
}: {
  readonly app: 'codex' | 'claude';
  readonly open: () => void;
}) {
  return (
    <div
      className={
        'flex min-h-0 flex-1 flex-col items-center justify-center gap-3 p-5 text-center ' +
        (app === 'claude' ? 'bg-[light-dark(#fcfaf5,#24231f)]' : '')
      }
    >
      <AppIcon app={app} size={44} />
      <h2 className="text-[clamp(17px,4cqw,28px)] font-semibold text-inherit">
        {app === 'claude' ? 'Claude' : 'Codex'}
      </h2>
      <p className="text-cell">
        이 응시에서는 시작할 때 연결한 Antigravity만 사용할 수 있어요.
      </p>
      <button
        className="flex items-center gap-2 rounded-panel border border-(--edge) px-3 py-2 text-cell hover:bg-(--hover)"
        onClick={open}
      >
        <AppIcon app="antigravity" size={18} /> Antigravity 열기
      </button>
    </div>
  );
}
