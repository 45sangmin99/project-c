import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  CheckCheck,
  ChevronDown,
  ChevronRight,
  CornerDownLeft,
  FilePlus2,
  FileText,
  Folder,
  FolderOpen,
  Lock,
  MessagesSquare,
  SquarePen,
  LogOut,
  Search,
  MousePointer2,
  Sparkles,
  Eye,
  Pencil,
  Paperclip,
  Play,
  X,
} from 'lucide-react';
import type { Problem } from '@/catalog';
import {
  answerFileName,
  CRITERIA,
  getFeedback,
  getTitle,
  type Chat,
  getFileError,
  STATEMENT,
  type Contact,
  type Studio,
  type WorkFile,
} from '@/solver';
import type { FileButton } from './panes';
import { HistoryList } from './conversations';
import styles from './studio.module.css';

export type Panel = '탐색기' | '검색' | '대화 기록';

function FileIcon({ name }: { name: string }) {
  return !isMaterial(name) && name.toLowerCase().endsWith('.md') ? (
    <b aria-hidden="true" className={styles.markdown}>
      M↓
    </b>
  ) : (
    <FileText size={15} />
  );
}
function isMaterial(name: string) {
  return name === STATEMENT || name === CRITERIA;
}

type SidePanelProps = {
  panel: Panel;
  studio: Studio;
  files: WorkFile[];
  contacts: Contact[];
  selected: string | null;
  answerName: string;
  openFile: (name: string, next?: Studio) => void;
  openContact: (person: string, index?: number) => void;
  onPanel: (panel: Panel) => void;
  onSelect: (index: number) => void;
  onAdd: () => void;
  onExit: () => void;
  threadCount: number;
  fileButton?: FileButton;
};

function getChatSummary(chat: Chat) {
  const last = chat.turns.at(-1);
  if (chat.draft.trim()) {
    return { excerpt: chat.draft, time: '작성 중' };
  }
  if (!last) {
    return { excerpt: '첫 메시지를 입력하세요', time: '새 세션' };
  }
  const minutes = Math.floor((Date.now() - last.time) / 60000);
  const time =
    minutes < 1
      ? '방금'
      : minutes < 60
        ? minutes + '분 전'
        : minutes < 1440
          ? Math.floor(minutes / 60) + '시간 전'
          : Math.floor(minutes / 1440) + '일 전';
  return { excerpt: last.question, time };
}

function SessionIcon() {
  return (
    <svg
      width="25"
      height="25"
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
    >
      <path d="M12 1.5C5.9 1.5 1 5.7 1 11.3a10 10 0 0 0 3.8 7.6L4 22c-.2.7.5 1.1 1.1.8L9.2 21c.9.2 1.8.3 2.8.3 6.1 0 11-4.4 11-10S18.1 1.5 12 1.5Z" />
      <path
        d="M12 6.8v9M8 9l8 4.6M8 13.6 16 9"
        stroke="var(--paper)"
        strokeWidth="1.9"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function SidePanel({
  panel,
  studio,
  files,
  contacts,
  selected,
  answerName,
  openFile,
  openContact,
  onPanel,
  onAdd,
  onSelect,
  onExit,
  threadCount,
  fileButton,
}: SidePanelProps) {
  const [isExpanded, setIsExpanded] = useState(true);
  const [showDocs, setShowDocs] = useState(true);
  const [query, setQuery] = useState('');
  const [filename, setFilename] = useState<string | null>(null);
  const [error, setError] = useState('');
  const searchRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const isArchive = panel === '대화 기록';
  useEffect(() => {
    if (panel !== '탐색기') {
      searchRef.current?.focus({ preventScroll: true });
    }
  }, [panel]);
  useEffect(() => {
    setIsExpanded(true);
  }, [studio.active]);
  useEffect(() => {
    if (!isExpanded) {
      return;
    }
    listRef.current
      ?.querySelector('[aria-current="true"]')
      ?.scrollIntoView({ block: 'nearest' });
  }, [studio.active, isExpanded]);
  useEffect(() => {
    if (selected && isMaterial(selected)) {
      setShowDocs(true);
    }
  }, [selected]);
  useEffect(() => {
    if (filename === '') {
      fileRef.current?.scrollIntoView({ block: 'nearest' });
      fileRef.current?.focus({ preventScroll: true });
    }
  }, [filename]);
  const term = query.trim().toLowerCase();
  const matches =
    !term || isArchive
      ? []
      : files.filter((file) =>
          (file.name + '\n' + file.text).toLowerCase().includes(term),
        );
  const placeholder =
    panel === '대화 기록' ? '담당자 또는 대화 내용 검색' : '세션 및 파일 검색';
  function createFile() {
    const name = filename?.trim() ?? '';
    const error = getFileError(name, files);
    if (error) {
      setError(error);
      return;
    }
    openFile(name, { ...studio, files: [...studio.files, { name, text: '' }] });
    setFilename(null);
  }
  const sessions = studio.chats
    .map((chat, index) => {
      const title = getTitle(chat, index);
      const { time, excerpt } = getChatSummary(chat);
      if (term && !(title + ' ' + excerpt).toLowerCase().includes(term)) {
        return null;
      }
      return (
        <button
          className={styles.session}
          key={index}
          aria-current={index === studio.active}
          title={title}
          onClick={() => {
            setQuery('');
            onSelect(index);
          }}
        >
          <span className={styles.summary}>
            <i />
            <b>{title}</b>
            <small>{time}</small>
          </span>
          <span className={styles.excerpt}>{excerpt}</span>
          <span className={styles.sessionInfo}>
            <Sparkles size={13} />
            라온
            <ChevronRight size={13} />
          </span>
        </button>
      );
    })
    .filter(Boolean);
  function fileRow(file: WorkFile) {
    const material = isMaterial(file.name);
    const hit = term
      ? file.text.split('\n').find((line) => line.toLowerCase().includes(term))
      : null;
    return (
      <button
        key={file.name}
        className={styles.file}
        data-answer={file.name === answerName}
        aria-current={selected === file.name}
        title={fileButton ? file.name + ' · 끌어서 화면 분할' : file.name}
        {...(fileButton
          ? fileButton(file.name, () => openFile(file.name))
          : { onClick: () => openFile(file.name) })}
      >
        <FileIcon name={file.name} />
        <span>
          {file.name}
          {hit && <small>{hit}</small>}
        </span>
        {material && <Lock size={12} />}
        {file.name === answerName && <b>제출</b>}
      </button>
    );
  }
  return (
    <>
      {isArchive && (
        <div className={styles.sideTitle}>
          <button
            className={styles.icon}
            title="워크스페이스로 돌아가기"
            aria-label="워크스페이스로 돌아가기"
            onClick={() => onPanel('탐색기')}
          >
            <ArrowLeft size={17} />
          </button>
          <h2>대화 기록</h2>
        </div>
      )}
      <label className={styles.finder}>
        <Search size={15} />
        <input
          type="search"
          ref={searchRef}
          aria-label={placeholder}
          placeholder={placeholder}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing) {
              return;
            }
            if (event.key === 'Escape' && query) {
              event.preventDefault();
              setQuery('');
            }
            if (event.key === 'Enter' && term) {
              event.currentTarget
                .closest('aside')
                ?.querySelector<HTMLButtonElement>('[data-results] button')
                ?.click();
            }
          }}
        />
        {fileButton && !isArchive && !query && <kbd>⌘P</kbd>}
      </label>
      <div className={styles.tree}>
        {isArchive ? (
          <div data-results>
            <HistoryList
              studio={studio}
              contacts={contacts}
              term={term}
              openContact={openContact}
            />
          </div>
        ) : term ? (
          <div data-results>
            {sessions.length > 0 && (
              <>
                <p>세션 {sessions.length}개</p>
                {sessions}
              </>
            )}
            {matches.length > 0 && (
              <>
                <p>파일 {matches.length}개</p>
                {matches.map(fileRow)}
              </>
            )}
            {!sessions.length && !matches.length && (
              <p>일치하는 세션이나 파일이 없습니다.</p>
            )}
          </div>
        ) : (
          <>
            <button
              className={styles.history}
              onClick={() => onPanel('대화 기록')}
            >
              <MessagesSquare size={16} />
              대화 기록<small>{threadCount}</small>
            </button>
            {fileButton && (
              <>
                <p className={styles.workspaceLabel}>워크스페이스</p>
                <div className={styles.branch}>
                  <button
                    className={styles.sessionToggle}
                    aria-expanded={isExpanded}
                    aria-controls="solver-sessions"
                    onClick={() => setIsExpanded(!isExpanded)}
                  >
                    {isExpanded ? (
                      <ChevronDown size={13} />
                    ) : (
                      <ChevronRight size={13} />
                    )}
                    <SessionIcon />
                    세션
                  </button>
                  <button
                    className={styles.icon}
                    aria-label="새 풀이 세션"
                    title="새 풀이 세션"
                    onClick={() => {
                      setIsExpanded(true);
                      onAdd();
                    }}
                  >
                    <SquarePen size={17} />
                  </button>
                </div>
                <div
                  id="solver-sessions"
                  ref={listRef}
                  role="group"
                  aria-label="풀이 세션"
                  hidden={!isExpanded}
                  className={styles.sessionList}
                >
                  {sessions}
                </div>
              </>
            )}
            <div className={styles.entries}>
              <div className={styles.branch}>
                <button
                  className={styles.folder}
                  aria-expanded={showDocs}
                  aria-controls="solver-materials"
                  onClick={() => setShowDocs(!showDocs)}
                >
                  {showDocs ? (
                    <>
                      <ChevronDown size={14} />
                      <FolderOpen size={16} />
                    </>
                  ) : (
                    <>
                      <ChevronRight size={14} />
                      <Folder size={16} />
                    </>
                  )}
                  문제 자료
                </button>
                <button
                  className={styles.icon}
                  title="새 파일"
                  aria-label="새 파일"
                  onClick={() => {
                    setFilename('');
                    setError('');
                  }}
                >
                  <FilePlus2 size={17} />
                </button>
              </div>
              <div
                hidden={!showDocs}
                id="solver-materials"
                className={styles.materials}
              >
                {files.filter((file) => isMaterial(file.name)).map(fileRow)}
              </div>
              {files.filter((file) => !isMaterial(file.name)).map(fileRow)}
              {filename !== null && (
                <form
                  onSubmit={(event) => {
                    event.preventDefault();
                    createFile();
                  }}
                >
                  <input
                    ref={fileRef}
                    required
                    maxLength={60}
                    placeholder="파일 이름"
                    aria-label="파일 이름"
                    value={filename}
                    onChange={(event) => {
                      setFilename(event.target.value);
                      setError('');
                    }}
                    onKeyDown={(event) => {
                      if (event.key === 'Escape') {
                        event.preventDefault();
                        setFilename(null);
                      }
                    }}
                  />
                  <button
                    type="submit"
                    title="파일 만들기"
                    aria-label="파일 만들기"
                  >
                    <CornerDownLeft size={16} />
                  </button>
                  <button
                    type="button"
                    aria-label="취소"
                    onClick={() => setFilename(null)}
                  >
                    <X size={15} />
                  </button>
                  {error && <small role="alert">{error}</small>}
                </form>
              )}
            </div>
          </>
        )}
      </div>
      {fileButton && (
        <div className={styles.sideFooter}>
          {!isArchive && (
            <span>
              <MousePointer2 size={14} />
              대화창으로 파일 끌어 놓기
            </span>
          )}
          <button
            title="저장 후 나가기"
            aria-label="저장 후 나가기"
            className={styles.icon}
            onClick={onExit}
          >
            <LogOut size={17} />
          </button>
        </div>
      )}
    </>
  );
}

function DocumentPreview({ file }: { file: WorkFile }) {
  if (!file.name.toLowerCase().endsWith('.md')) {
    return <pre>{file.text}</pre>;
  }
  return file.text.split('\n').map((line, index) => {
    if (line.startsWith('# ')) {
      return <h2 key={index}>{line.slice(2)}</h2>;
    }
    if (line.startsWith('## ')) {
      return <h3 key={index}>{line.slice(3)}</h3>;
    }
    return (
      <p key={index}>
        {line
          .replace(/^[-*] /, '• ')
          .split('**')
          .map((part, i) => (i % 2 ? <strong key={i}>{part}</strong> : part))}
      </p>
    );
  });
}

type EditorProps = {
  fileButton?: FileButton;
  onFlip?: () => void;
  file: WorkFile;
  problem: Problem;
  hasError: boolean;
  onBack: () => void;
  onEdit: (text: string) => void;
  onAttach: (attachment: WorkFile) => void;
};
export function Editor({
  fileButton,
  onFlip,
  file,
  problem,
  hasError,
  onBack,
  onEdit,
  onAttach,
}: EditorProps) {
  const [preview, setPreview] = useState(isMaterial(file.name));
  const [isChecking, setIsChecking] = useState(false);
  const editorRef = useRef<HTMLTextAreaElement>(null);
  const linesRef = useRef<HTMLDivElement>(null);
  const isAnswer = file.name === answerFileName(problem);
  useEffect(() => {
    editorRef.current?.focus({ preventScroll: true });
  }, [preview]);
  function attach() {
    const box = editorRef.current;
    const selection =
      box && file.text.slice(box.selectionStart, box.selectionEnd);
    onAttach(
      selection ? { name: file.name + ' (선택 영역)', text: selection } : file,
    );
  }
  return (
    <section className={styles.document} aria-label="파일 편집기">
      <div className={styles.path}>
        {fileButton && onFlip ? (
          <button
            className={styles.fileTitle}
            title={file.name + ' · 드래그로 이동, 클릭으로 두 창 위치 바꾸기'}
            {...fileButton(file.name, onFlip)}
          >
            <FileIcon name={file.name} />
            <span>{file.name}</span>
          </button>
        ) : (
          <span className={styles.fileTitle}>
            <FileIcon name={file.name} />
            <span>{file.name}</span>
          </span>
        )}
        {isMaterial(file.name) && <Lock size={13} />}
        {isAnswer && !problem.solution && (
          <button
            title={
              problem.type === 'AI 실습' ? '모의 실행' : '제출 전 모의 점검'
            }
            aria-label={
              problem.type === 'AI 실습' ? '모의 실행' : '제출 전 모의 점검'
            }
            disabled={!file.text.trim()}
            onClick={() => setIsChecking(!isChecking)}
            aria-pressed={isChecking}
          >
            <Play size={14} />
            <span>
              {problem.type === 'AI 실습' ? '모의 실행' : '제출 전 모의 점검'}
            </span>
          </button>
        )}
        <button
          className={styles.icon}
          title="선택 영역 또는 파일 첨부"
          aria-label="선택 영역 또는 파일 첨부"
          disabled={!file.text.trim()}
          onClick={attach}
        >
          <Paperclip size={16} />
        </button>
        {!isMaterial(file.name) && (
          <div className={styles.modes}>
            <button
              title="편집"
              aria-label="편집"
              aria-pressed={!preview}
              onClick={() => setPreview(false)}
            >
              <Pencil size={14} />
              <span>편집</span>
            </button>
            <button
              title="미리보기"
              aria-label="미리보기"
              aria-pressed={preview}
              onClick={() => setPreview(true)}
            >
              <Eye size={14} />
              <span>미리보기</span>
            </button>
          </div>
        )}
        {fileButton && (
          <button
            className={styles.icon}
            title="문서 닫기"
            aria-label="문서 닫기"
            onClick={onBack}
          >
            <X size={16} />
          </button>
        )}
      </div>
      {preview ? (
        <div className={styles.reader} tabIndex={0}>
          <article>
            <DocumentPreview file={file} />
          </article>
        </div>
      ) : (
        <div className={styles.edit}>
          <div ref={linesRef} aria-hidden="true">
            {file.text
              .split('\n')
              .map((_, index) => index + 1)
              .join('\n')}
          </div>
          <textarea
            key={file.name}
            wrap="off"
            ref={editorRef}
            value={file.text}
            spellCheck={false}
            aria-label={isAnswer ? '답안' : file.name + ' 편집기'}
            maxLength={20000}
            placeholder={
              isAnswer
                ? '답안을 작성하세요.'
                : '풀이에 필요한 내용을 메모하세요.'
            }
            onScroll={(event) => {
              if (linesRef.current) {
                linesRef.current.scrollTop = event.currentTarget.scrollTop;
              }
            }}
            onChange={(event) => {
              onEdit(event.target.value);
              setIsChecking(false);
            }}
            onKeyDown={(event) => {
              if (
                isAnswer &&
                !problem.solution &&
                (event.metaKey || event.ctrlKey) &&
                event.key === 'Enter' &&
                file.text.trim()
              ) {
                event.preventDefault();
                setIsChecking(true);
              }
            }}
          />
        </div>
      )}
      {isChecking && (
        <div role="status" className={styles.checks}>
          <button
            aria-label="점검 닫기"
            className={styles.icon}
            onClick={() => setIsChecking(false)}
          >
            <X size={15} />
          </button>
          <b>제출 전 모의 점검</b>
          <p>{getFeedback(problem, file.text)}</p>
          <small>평가 항목별 키워드로 점검한 결과입니다.</small>
        </div>
      )}
      <div className={styles.status}>
        {isMaterial(file.name) ? (
          '읽기 전용'
        ) : (
          <>
            <CheckCheck size={14} />
            {hasError ? '임시 저장' : '자동 저장됨'}
          </>
        )}
        <span>
          {isAnswer ? '제출 파일 · ' : ''}
          {file.text.length.toLocaleString('ko-KR')}자
        </span>
      </div>
    </section>
  );
}
