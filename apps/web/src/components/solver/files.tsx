import { useEffect, useRef, useState } from 'react';
import {
  ArrowUpRight,
  CheckCheck,
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  FilePlus2,
  FileText,
  FilePenLine,
  FileSpreadsheet,
  Folder,
  FolderOpen,
  Lock,
  MessageSquarePlus,
  MessagesSquare,
  Eye,
  Pencil,
  Paperclip,
  Play,
  Save,
  X,
} from 'lucide-react';
import { OriginalStatement } from '../problems/original-statement';
import { PracticeItem } from '../problems/practice-item';
import {
  ANSWER,
  STATEMENT,
  getFeedback,
  getTitle,
  type Contact,
  type Studio,
  type WorkFile,
} from './solver';
import { NewFileRow, type FileActions } from './file-tools';
import type { FileButton } from './panes';
import { HistoryList } from './conversations';
import styles from './studio.module.css';

export type Panel = '탐색기' | '검색' | '세션 기록' | '담당자 대화' | '설정';

function FileIcon({
  name,
  canEdit,
}: {
  readonly name: string;
  readonly canEdit: boolean;
}) {
  if (canEdit) return <FilePenLine size={14} />;
  return name.endsWith('.csv') ? (
    <FileSpreadsheet size={14} />
  ) : (
    <FileText size={14} />
  );
}
type SidePanelProps = {
  readonly hasSampleAnswer: boolean;
  readonly panel: Panel;
  readonly studio: Studio;
  readonly files: WorkFile[];
  readonly contacts: Contact[];
  readonly selected?: string;
  readonly openFile: (name: string) => void;
  readonly openContact: (person: string, index?: number) => void;
  readonly onSelect: (index: number) => void;
  readonly onAdd?: () => void;
  readonly validatePath?: FileActions['validatePath'];
  readonly onCreate: (name: string) => void;
  readonly onTheme: () => void;
  readonly onReset: () => void;
  readonly fileButton: FileButton;
};
export function SidePanel({
  hasSampleAnswer,
  panel,
  studio,
  files,
  contacts,
  selected,
  openFile,
  openContact,
  onSelect,
  onAdd,
  validatePath,
  onCreate,
  fileButton,
  onTheme,
  onReset,
}: SidePanelProps) {
  const [collapsed, setCollapsed] = useState<string[]>([]);
  const [query, setQuery] = useState('');
  const [adding, setAdding] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    searchRef.current?.focus({ preventScroll: true });
  }, [panel]);
  useEffect(() => {
    listRef.current
      ?.querySelector('[aria-current=true]')
      ?.scrollIntoView({ block: 'nearest' });
  }, [studio.active]);
  const term = query.trim().toLowerCase();
  const sessions = studio.chats
    .map((chat, index) => {
      const name = getTitle(chat, index);
      if (
        term &&
        ![name, chat.draft, ...chat.turns.map((turn) => turn.question)].some(
          (t) => t.toLowerCase().includes(term),
        )
      )
        return null;
      return (
        <button
          key={index}
          className={styles.session}
          aria-current={index === studio.active}
          title={name + ' · 끌어서 분할'}
          {...fileButton(name, () => onSelect(index), index)}
        >
          <i />
          <span>{name}</span>
        </button>
      );
    })
    .filter(Boolean);
  function fileRow(file: WorkFile) {
    const name = file.name;
    return (
      <button
        key={name}
        className={styles.file}
        aria-current={selected === name}
        title={name + ' · 끌어서 분할'}
        {...fileButton(name, () => openFile(name))}
      >
        <FileIcon name={name} canEdit={studio.files.includes(file)} />
        <span>{name.split('/').at(-1)}</span>
        {!studio.files.includes(file) && <Lock size={11} />}
        {hasSampleAnswer && name === ANSWER && <b>제출</b>}
      </button>
    );
  }
  const folders = [
    '세션',
    '문제 자료',
    ...new Set(
      files
        .filter((file) => file.name.includes('/'))
        .map((file) => file.name.split('/')[0]),
    ),
  ];
  function folder(name: string, children: React.ReactNode) {
    const closed = collapsed.includes(name);
    return (
      <div key={name}>
        <button
          className={styles.folder}
          aria-expanded={!closed}
          onClick={() =>
            setCollapsed(
              closed
                ? collapsed.filter((key) => key !== name)
                : [...collapsed, name],
            )
          }
        >
          {closed ? <ChevronRight size={14} /> : <ChevronDown size={14} />}
          {name === '세션' ? (
            <MessagesSquare size={15} />
          ) : closed ? (
            <Folder size={15} />
          ) : (
            <FolderOpen size={15} />
          )}
          {name}
        </button>
        <div
          hidden={closed}
          className={name === '세션' ? styles.sessionList : styles.materials}
        >
          {children}
        </div>
      </div>
    );
  }
  const hits = term
    ? files.filter((f) => (f.name + ' ' + f.text).toLowerCase().includes(term))
    : [];
  if (panel === '설정')
    return (
      <>
        <h3>설정</h3>
        <button className={styles.file} onClick={onTheme}>
          <Eye size={16} />
          테마 바꾸기
        </button>
        <button className={styles.file} onClick={onReset}>
          창 위치 초기화
        </button>
        <p>사이드 패널　⌘ / Ctrl B</p>
      </>
    );
  if (panel === '검색' || panel === '담당자 대화')
    return (
      <>
        <h3>{panel}</h3>
        <input
          type="search"
          ref={searchRef}
          aria-label={panel}
          placeholder={
            panel === '검색' ? '세션 및 파일 검색' : '담당자 또는 대화 검색'
          }
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.nativeEvent.isComposing)
              listRef.current?.querySelector('button')?.click();
          }}
        />
        <div ref={listRef}>
          {panel === '담당자 대화' ? (
            <HistoryList
              contacts={contacts}
              studio={studio}
              term={term}
              openContact={openContact}
            />
          ) : (
            <>
              {sessions}
              {(term ? hits : files).map(fileRow)}
              {!sessions.length && !hits.length && (
                <p>일치하는 결과가 없습니다.</p>
              )}
            </>
          )}
        </div>
      </>
    );
  if (panel === '세션 기록')
    return (
      <>
        <h3>세션 기록</h3>
        {sessions}
      </>
    );
  return (
    <>
      <div className={styles.panelTools}>
        <strong>탐색기</strong>
        {onAdd && (
          <button
            className={styles.icon}
            title="새 세션"
            aria-label="새 세션"
            onClick={() => {
              setCollapsed(collapsed.filter((key) => key !== '세션'));
              onAdd();
            }}
          >
            <MessageSquarePlus size={17} />
          </button>
        )}
        <button
          className={styles.icon}
          title="새 파일"
          aria-label="새 파일"
          onClick={() => setAdding(true)}
        >
          <FilePlus2 size={17} />
        </button>
        <button
          className={styles.icon}
          title={collapsed.length ? '모두 펼치기' : '모두 접기'}
          aria-label={collapsed.length ? '모두 펼치기' : '모두 접기'}
          onClick={() => setCollapsed(collapsed.length ? [] : folders)}
        >
          {collapsed.length ? (
            <ChevronsUpDown size={17} />
          ) : (
            <ChevronsDownUp size={17} />
          )}
        </button>
      </div>
      <div ref={listRef}>{folder('세션', sessions)}</div>
      <div className={styles.entries}>
        {folder(
          '문제 자료',
          files
            .filter((f) => !studio.files.includes(f) && !f.name.includes('/'))
            .map(fileRow),
        )}
        {folders
          .slice(2)
          .map((name) =>
            folder(
              name,
              files.filter((f) => f.name.startsWith(name + '/')).map(fileRow),
            ),
          )}
        {adding && (
          <NewFileRow
            variant="orca"
            validatePath={validatePath}
            files={files}
            onCancel={() => setAdding(false)}
            onCreate={onCreate}
          />
        )}
        {studio.files.filter((file) => !file.name.includes('/')).map(fileRow)}
      </div>
    </>
  );
}

export function DocumentPreview({ file }: { file: WorkFile }) {
  if (file.original) {
    return <OriginalStatement text={file.text} />;
  }
  if (!file.name.toLowerCase().endsWith('.md')) {
    return <pre>{file.text}</pre>;
  }
  return file.text.split('\n').map((line, index) => {
    if (file.name === STATEMENT && line.startsWith('- [')) {
      return (
        <p key={index}>
          • <PracticeItem text={line.slice(2)} />
        </p>
      );
    }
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
  readonly hasSampleAnswer: boolean;
  readonly canEdit: boolean;
  fileButton?: FileButton;
  onFlip?: () => void;
  file: WorkFile;
  hasError: boolean;
  onBack: () => void;
  onOpenEditor: () => void;
  onEdit: (text: string) => void;
  onAttach: (attachment: WorkFile) => void;
  readonly onSave?: () => void;
};
export function Editor({
  hasSampleAnswer,
  canEdit,
  fileButton,
  onFlip,
  file,
  hasError,
  onBack,
  onOpenEditor,
  onEdit,
  onAttach,
  onSave,
}: EditorProps) {
  const [preview, setPreview] = useState(!canEdit);
  const [isChecking, setIsChecking] = useState(false);
  const editorRef = useRef<HTMLTextAreaElement>(null);
  const linesRef = useRef<HTMLDivElement>(null);
  const isAnswer = hasSampleAnswer && file.name === ANSWER;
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
            <FileIcon name={file.name} canEdit={canEdit} />
            <span>{file.name}</span>
          </button>
        ) : (
          <span className={styles.fileTitle}>
            <FileIcon name={file.name} canEdit={canEdit} />
            <span>{file.name}</span>
          </span>
        )}
        {!canEdit && <Lock size={13} />}
        {isAnswer && (
          <button
            title={'제출 전 모의 점검'}
            aria-label={'제출 전 모의 점검'}
            disabled={!file.text.trim()}
            onClick={() => setIsChecking(!isChecking)}
            aria-pressed={isChecking}
          >
            <Play size={14} />
            <span>{'제출 전 모의 점검'}</span>
          </button>
        )}
        <button
          className={styles.icon}
          title={onSave ? '파일 경로 첨부' : '선택 영역 또는 파일 첨부'}
          aria-label={onSave ? '파일 경로 첨부' : '선택 영역 또는 파일 첨부'}
          disabled={!file.text.trim()}
          onClick={attach}
        >
          <Paperclip size={16} />
        </button>
        {onSave && (
          <button
            className={styles.icon}
            title="저장"
            aria-label="저장"
            onClick={onSave}
            disabled={!file.modified}
          >
            <Save size={15} />
          </button>
        )}
        {canEdit && (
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
        <button
          className={styles.icon}
          onClick={onOpenEditor}
          title="VS Code에서 열기"
          aria-label="VS Code에서 열기"
        >
          <ArrowUpRight size={15} />
        </button>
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
            maxLength={onSave ? 2 * 1024 * 1024 : 200000}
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
                onSave &&
                (event.metaKey || event.ctrlKey) &&
                event.key.toLowerCase() === 's'
              ) {
                event.preventDefault();
                onSave();
              }
              if (
                isAnswer &&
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
          <p>{getFeedback(file.text)}</p>
          <small>파일의 분량과 검증 관련 키워드만 확인합니다.</small>
        </div>
      )}
      <div className={styles.status}>
        {!canEdit ? (
          '읽기 전용'
        ) : (
          <>
            <CheckCheck size={14} />
            {onSave
              ? file.modified
                ? '미저장'
                : '저장됨'
              : hasError
                ? '임시 저장'
                : '자동 저장됨'}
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
