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
import { APP_NAMES } from '../windows';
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

// 실행기가 확인하는 모델 값은 그대로 전송하고 화면에만 RAON을 표시한다.
function toolLabel(model: string): string {
  return model === '라온' ? APP_NAMES.orca : model;
}

interface AgentProps {
  readonly link: PracticeLink;
  readonly windows: Windows;
  readonly work: WorkFiles;
  readonly request: string;
  readonly attempt: WorkspaceStatus;
  readonly model: string;
  readonly onModel: (value: string) => void;
  readonly samplePrompt?: string;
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
  samplePrompt,
  onStart,
  disabled,
}: AgentProps) {
  const { current, connected } = link;
  const [attachment, setAttachment] = useState('');

  const ready = attempt.state === 'READY';
  if (!ready)
    return (
      <PracticeOrca
        windows={windows}
        work={work}
        onAttach={() => setAttachment(work.draft.path)}
      >
        <AgentChat
          samplePrompt={model === '라온' ? samplePrompt : undefined}
          {...{ link, windows, work, request, attachment, setAttachment }}
        />
      </PracticeOrca>
    );
  const available = current.loginReady && current.models.includes(model);
  return (
    <section className="flex min-h-0 flex-1 flex-col overflow-auto rounded-[14px] bg-(--paper) px-5 py-6 text-(--text)">
      <div className="m-auto w-full max-w-[460px] text-center [--radius-control:12px]">
        <h2 className="text-[22px] font-bold tracking-tight [color:var(--text)]">
          {attempt.model ? '이전 도구로 이어 풀기' : '어떤 도구로 시작할까요?'}
        </h2>
        <p className="mt-2 text-[14px] text-(--sub)">
          {samplePrompt
            ? '시연 모드 · RAON을 선택하면 Tab으로 예시 프롬프트를 입력할 수 있어요. 대화와 평가는 예시로 진행돼요.'
            : '어떤 도구를 선택해도 RAON이 답변하고 코드를 작성해요.'}
        </p>
        <fieldset
          className="mt-6 grid grid-cols-3 gap-2.5"
          disabled={!!attempt.model || !connected}
        >
          <legend className="sr-only">사용할 도구</legend>
          {current.models.map((name) => (
            <label
              key={name}
              className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-[16px] border border-(--edge) bg-(--pale) px-1 py-4 text-[14px] font-semibold transition-colors hover:bg-(--hover) has-checked:border-(--accent) has-checked:bg-(--tint) has-checked:text-(--accent) has-checked:ring-1 has-checked:ring-(--accent) has-focus-visible:outline-2 has-focus-visible:outline-offset-4 has-disabled:cursor-default"
            >
              <input
                className="sr-only"
                type="radio"
                name="practice-tool"
                value={name}
                checked={model === name}
                onChange={() => onModel(name)}
              />
              <AppIcon
                app={
                  name === 'Codex'
                    ? 'codex'
                    : name === 'Claude Code'
                      ? 'claude'
                      : 'orca'
                }
                size={42}
              />
              {toolLabel(name)}
            </label>
          ))}
        </fieldset>
        {!available && (
          <div
            role="status"
            className="my-3 rounded-[12px] bg-(--pale) p-4 text-[14px]"
          >
            <p className="[color:var(--text)]">
              도구 목록을 확인하지 못했어요. 같은 작업 공간에 다시 연결해
              주세요.
            </p>
            <Button className="mt-3" size="small" onClick={link.reconnect}>
              다시 연결
            </Button>
          </div>
        )}
        <p className="mt-6 text-[13px] text-(--sub)">
          {attempt.model
            ? '복구한 파일로 작업을 이어갑니다.'
            : '문제를 시작하면 풀이 시간이 흐르고 도구를 변경할 수 없어요.'}
        </p>
        <Button
          className="mt-3 w-full"
          size="large"
          variant="primary"
          onClick={onStart}
          disabled={disabled || !connected || !available}
        >
          {attempt.model ? '풀이 재개' : '문제 시작'}
        </Button>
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
        <AppIcon app="orca" size={24} /> {APP_NAMES.orca}
      </div>
      <p>{line.text}</p>
    </article>
  );
}

interface ChatProps {
  readonly samplePrompt?: string;
  readonly link: PracticeLink;
  readonly windows: Windows;
  readonly work: WorkFiles;
  readonly request: string;
  readonly attachment: string;
  readonly setAttachment: (path: string) => void;
}
function AgentChat({
  samplePrompt,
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
  const suggestion =
    !draft && !attachment && !picker && !active && connected
      ? samplePrompt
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
      <div className={styles.sessionBar + ' yl-heading'}>
        <AppIcon app="orca" size={18} />
        <h2>
          {APP_NAMES.orca}
          {samplePrompt && ' · 시연'}
        </h2>
        <span aria-hidden="true" />
      </div>
      <div className={styles.log} ref={area} role="log" aria-label="RAON 대화">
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
          aria-label="RAON에게 요청"
          rows={1}
          maxLength={16000}
          placeholder={
            suggestion ? 'Tab으로 예시 프롬프트 채우기' : 'RAON에게 요청하기'
          }
          aria-keyshortcuts={suggestion ? 'Tab' : undefined}
          style={
            samplePrompt && draft.includes('\n')
              ? { height: 'min(22dvh, 154px)' }
              : undefined
          }
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            // 시연 화면의 비어 있는 입력창에서만 예시를 채운다. 전송은 별도다.
            if (
              suggestion &&
              e.key === 'Tab' &&
              !e.shiftKey &&
              !e.altKey &&
              !e.ctrlKey &&
              !e.metaKey &&
              !e.repeat &&
              !e.nativeEvent.isComposing
            ) {
              e.preventDefault();
              setDraft(suggestion);
              return;
            }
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
          <small className="min-w-0 truncate" title="RAON이 답변합니다">
            {c.model && toolLabel(c.model) !== APP_NAMES.orca
              ? c.model + ' · ' + APP_NAMES.orca
              : APP_NAMES.orca}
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
