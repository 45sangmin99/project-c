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
import { PracticeTerminal } from './practice-terminal';
import { getContacts } from '../solver';
import { Button } from '../../ui/button';
import { SlackPane } from '../conversations';
import { PaperIcon } from '../mac-desktop/paper-icon';
import type { SidebarState } from '../mac-desktop/app-frame';
import type { Windows } from '../mac-desktop/use-windows';
import { PracticeOrca, type WorkFiles } from './practice-orca';
import desktop from '../desktop.module.css';
import styles from '../studio.module.css';

import type { PracticeLink } from './use-practice-link';
import {
  activeProvider,
  nativeProvider,
  needsLogin,
  studioAssistant,
  studioChoices,
} from './studio-session';

function assistant(personal: boolean, provider?: string | null) {
  if (provider === 'pi') return { icon: 'vsc' as const, name: 'Pi' };
  return personal
    ? { icon: 'antigravity' as const, name: 'Antigravity' }
    : { icon: 'orca' as const, name: 'RAON' };
}

interface AgentProps {
  readonly inline?: boolean;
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
  inline,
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
  const { current, connected, send } = link;
  const provider = activeProvider(current, attempt);
  const ai = studioAssistant(provider);
  const personal = needsLogin(provider);
  const [attachment, setAttachment] = useState('');

  const ready = attempt.state === 'READY';
  if (ready && !provider)
    return (
      <section
        data-ai-choices
        className="m-auto grid w-full max-w-md gap-3 overflow-auto p-5"
      >
        <h2 className="title-dialog">어떤 AI로 풀까요?</h2>
        <p className="text-cell">
          선택한 AI로 로그인과 모델 설정을 진행합니다. 문제를 시작하면 풀이
          시간이 흐릅니다.
        </p>
        {studioChoices(current.providers).map(({ provider, ...info }) => {
          return (
            <button
              key={provider}
              disabled={!connected}
              className="flex items-center gap-3 rounded-control border border-(--edge) p-3 text-left hover:bg-(--hover) focus-visible:outline-2"
              onClick={() => send({ type: 'login.choose', data: { provider } })}
            >
              <AppIcon app={info.icon} size={32} />
              <span className="min-w-0">
                <strong>{info.name}</strong>
                <span className="text-cell mt-1 block">{info.detail}</span>
              </span>
            </button>
          );
        })}
      </section>
    );
  if (!provider || !ai)
    return (
      <p role="status" className="m-auto">
        선택한 AI를 확인하고 있어요.
      </p>
    );
  const { icon, name } = ai;
  if (personal && !current.loginReady)
    return (
      <>
        <div className="shrink-0 bg-(--paper) p-5">
          <h2 className="title-dialog">{name}에 로그인하세요</h2>
          <p className="text-cell mt-2">
            {provider === 'codex'
              ? '공식 로그인 페이지에 아래 기기 코드를 입력하세요.'
              : '승인 코드는 아래 로그인 터미널에만 붙여 넣으세요.'}{' '}
            로그인 내용은 풀이 기록에 포함되지 않아요. AI 사용량은 본인 계정에서
            차감됩니다.
          </p>
        </div>
        <PracticeTerminal
          kind="login"
          provider={provider}
          link={link}
          live={connected}
          autoLogin={inline}
        />
      </>
    );
  if (!ready && nativeProvider(provider))
    return (
      <PracticeTerminal
        kind="agent"
        provider={provider}
        link={link}
        live={connected && current.state === 'RUNNING' && !disabled}
      />
    );
  if (!ready && inline)
    return (
      <AgentChat
        inline
        provider={provider}
        {...{ link, windows, work, request, attachment, setAttachment }}
      />
    );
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
  const available = current.loginReady && current.models.includes(model);
  return (
    <section className="flex min-h-0 flex-1 overflow-auto bg-(--paper) px-6 py-5 text-(--text)">
      <div className="m-auto grid w-full max-w-md gap-4">
        <h2 className="title-dialog flex items-center gap-3">
          <AppIcon app={icon} size={32} />
          {name}
          {provider === 'raon' ? '으로' : '로'}{' '}
          {attempt.model ? '이어 풀기' : '문제 풀기'}
        </h2>
        <p className="text-cell">
          {attempt.model
            ? '저장한 파일과 처음 선택한 모델로 작업을 이어갑니다.'
            : '문제 시작을 누르면 자료가 열리고 풀이 시간이 흐릅니다. 시작 후에는 AI와 모델을 바꿀 수 없습니다.'}
        </p>
        {nativeProvider(provider) && (
          <p className="text-cell">
            아래 입력칸에 질문을 쓰면 민감한 값을 가리고 CLI에 보냅니다. 새
            고지에 동의한 응시에서는 질문, 최종 답변, 도구 입력과 결과를
            기록해요. 로그인과 터미널 화면은 저장하지 않아요.
          </p>
        )}
        <label className="label-field grid min-w-0 gap-2">
          사용할 모델
          <select
            className="min-h-control w-full min-w-0 truncate rounded-control border border-(--edge) bg-(--paper) px-3 text-base"
            disabled={!!attempt.model || !connected}
            value={model}
            onChange={(event) => onModel(event.target.value)}
          >
            {!current.models.length && <option value="">모델 확인 중</option>}
            {current.models.map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </select>
        </label>
        {!available && (
          <p className="text-cell" role="status">
            모델을 확인할 수 없어요.{' '}
            <button className="underline" onClick={link.reconnect}>
              다시 연결
            </button>
          </p>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="primary"
            onClick={onStart}
            disabled={disabled || !connected || !available}
          >
            {attempt.model ? '풀이 재개' : '문제 시작'}
          </Button>
          {personal && (
            <Button
              variant="subtle"
              onClick={() => send({ type: 'login.logout' })}
            >
              로그아웃
            </Button>
          )}
        </div>
      </div>
    </section>
  );
}

interface Staff {
  readonly client: string;
  readonly request: string;
}
type StaffProps = (SidebarState | { readonly inline: true }) & {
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

  const conversation = (
    <>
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
    </>
  );
  if ('inline' in sidebar)
    return (
      <div className={styles.studio + ' ' + desktop.channel} data-theme="light">
        <header className={desktop.topic}>
          <AppIcon app="slack" size={22} />
          <strong>Slack</strong>
          <button
            type="button"
            aria-pressed={materials}
            onClick={() => {
              setMaterials(!materials);
              setArchive(false);
            }}
          >
            문제 자료
          </button>
          <button
            type="button"
            aria-pressed={archive}
            onClick={() => {
              setArchive(!archive);
              setMaterials(false);
            }}
          >
            대화 기록
          </button>
        </header>
        {conversation}
      </div>
    );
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
      {conversation}
    </SlackPane>
  );
}

function Line({
  line,
  personal,
  provider,
}: {
  readonly line: WorkspaceChatLine;
  readonly personal: boolean;
  readonly provider?: string | null;
}) {
  const { icon, name } = assistant(personal, provider);
  return line.role === 'user' ? (
    <article>
      <div className={styles.user + ' yl-question'}>{line.text}</div>
    </article>
  ) : (
    <article>
      <div className={styles.speaker}>
        <AppIcon app={icon} size={24} /> {name}
      </div>
      <p>{line.text}</p>
    </article>
  );
}

interface ChatProps {
  readonly provider?: ReturnType<typeof activeProvider>;
  readonly inline?: boolean;
  readonly link: PracticeLink;
  readonly windows: Windows;
  readonly work: WorkFiles;
  readonly request: string;
  readonly attachment: string;
  readonly setAttachment: (path: string) => void;
}
function AgentChat({
  inline,
  provider,
  link,
  windows,
  work,
  request,
  attachment,
  setAttachment,
}: ChatProps) {
  const [draft, setDraft] = useState('');
  const [picker, setPicker] = useState(false);
  const prompt = useRef<HTMLTextAreaElement>(null);
  const area = useRef<HTMLDivElement>(null);
  const { current: c, send, connected } = link;
  const info = studioAssistant(provider ?? c.provider ?? null);
  const personal = info?.icon === 'antigravity';
  const { icon, name } = info?.name === 'Pi' ? info : assistant(personal);
  const previous = c.history.filter(
    (line) => line.role === 'agent' || line.role === 'user',
  );
  const { active, messages: lines } = c;
  const retry =
    c.interrupted && !needsLogin(c.provider ?? null)
      ? lines.findLast((line) => line.role === 'user')
      : undefined;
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
  const disabled = !draft.trim() || text.length > 16000 || !connected;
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
      {!inline && (
        <div className={styles.sessionBar + ' yl-heading'}>
          <AppIcon app={icon} size={18} />
          <h2>{name}</h2>
          <span aria-hidden="true" />
        </div>
      )}
      <div
        className={styles.log}
        ref={area}
        role="log"
        aria-label={name + ' 대화'}
      >
        {!previous.length && !lines.length && !active && (
          <article className={styles.welcome}>
            <span className={styles.brand + ' yl-art'}>
              <AppIcon app={icon} size={inline ? 42 : 24} />
            </span>
            {inline ? <h2>어떤 작업부터 시작할까요?</h2> : <p>{request}</p>}
            <p>
              작업 폴더의 파일을 함께 확인하거나, 만들고 싶은 결과물을 설명해
              주세요.
            </p>
            {inline && (
              <div className={styles.shortcuts}>
                {['문제의 요구사항 정리하기', '실행과 검증 방법 확인하기'].map(
                  (label, index) => (
                    <button
                      key={label}
                      onClick={() => {
                        setDraft(
                          index === 0
                            ? '과제 자료를 읽고 필수 요구사항과 제약 조건을 정리해 줘.'
                            : '작업 폴더를 확인하고 실행 방법과 검증할 항목을 정리해 줘.',
                        );
                        if (work.statement) setAttachment(work.statement);
                        prompt.current?.focus();
                      }}
                    >
                      {label}
                      <ArrowUpRight size={16} />
                    </button>
                  ),
                )}
              </div>
            )}
            {!inline && work.statement && (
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
            {!inline && (
              <button
                className={styles.ask}
                onClick={() => windows.open('slack')}
              >
                @ 담당자에게 묻기 <ArrowUpRight size={16} />
              </button>
            )}
          </article>
        )}
        {previous.map((line, i) => (
          <Line
            provider={provider ?? c.provider}
            personal={personal}
            key={i}
            line={line}
          />
        ))}
        {!!previous.length && (
          <p className="text-caption my-3 border-t border-divider pt-3">
            여기까지가 복구한 이전 대화입니다.
          </p>
        )}
        {lines.map((line, i) => (
          <Line
            provider={provider ?? c.provider}
            personal={personal}
            key={i}
            line={line}
          />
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
          <Line
            provider={provider ?? c.provider}
            personal={personal}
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
            {retry?.requestId && !active && !draft && !attachment && (
              <button
                type="button"
                className="ml-2 underline"
                disabled={!connected}
                onClick={() =>
                  send({
                    type: 'chat.send',
                    requestId: crypto.randomUUID(),
                    data: { text: retry.text, retryOf: retry.requestId },
                  })
                }
              >
                이전 요청 다시 보내기
              </button>
            )}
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
          ref={prompt}
          aria-label={name + '에게 요청'}
          rows={1}
          maxLength={16000}
          placeholder={inline ? info?.placeholder : name + '에게 요청하기'}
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
        {text.length > 16000 && (
          <p role="alert">파일 경로를 포함해 16,000자까지 입력할 수 있어요.</p>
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
            {c.model ?? name}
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
