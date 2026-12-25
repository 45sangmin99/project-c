import { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ChevronLeft,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  FolderOpen,
  LayoutGrid,
  List,
  Download,
  FileCode2,
  FileSpreadsheet,
  FileText,
  Folder,
  Paperclip,
  Search,
} from 'lucide-react';
import { APPS, SYMBOLS } from './icons';
import type { AppId, AssistantId } from './icons';
import { readTable, RESOURCES } from './scenario';
import type { Resource } from './scenario';
import type { Work } from './session';
import styles from './resources.module.css';

function Table({ resource }: { resource: Resource }) {
  const [query, setQuery] = useState('');
  const [order, setOrder] = useState({ column: -1, isReverse: false });
  const [columns, ...records] = readTable(resource.content);
  const matches = records.filter((row) =>
    row.some((field) =>
      field.toLowerCase().includes(query.toLowerCase().trim()),
    ),
  );
  if (order.column >= 0) {
    const collator = new Intl.Collator('ko', { numeric: true });
    matches.sort(
      (left, right) =>
        collator.compare(left[order.column], right[order.column]) *
        (order.isReverse ? -1 : 1),
    );
  }
  return (
    <>
      <div className={styles.scroll}>
        <table aria-label={resource.name}>
          <thead>
            <tr>
              {columns.map((column, index) => {
                const isActive = order.column === index;
                return (
                  <th
                    key={column}
                    aria-sort={
                      isActive
                        ? order.isReverse
                          ? 'descending'
                          : 'ascending'
                        : 'none'
                    }
                  >
                    <button
                      onClick={() =>
                        setOrder({
                          column: index,
                          isReverse: isActive && !order.isReverse,
                        })
                      }
                    >
                      {column}
                      {isActive &&
                        (order.isReverse ? (
                          <ArrowDown size={13} />
                        ) : (
                          <ArrowUp size={13} />
                        ))}
                    </button>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {matches.map((row, index) => (
              <tr key={index}>
                {row.map((value, i) => (
                  <td key={columns[i]}>{value}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {!matches.length && <p>검색 결과가 없습니다.</p>}
      </div>
      <footer>
        <label className={styles.search}>
          <Search size={14} />
          <input
            type="search"
            placeholder="행 검색"
            aria-label="행 검색"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        <span aria-live="polite">
          {matches.length} / {records.length}행
        </span>
      </footer>
    </>
  );
}

type ViewerProps = {
  resource: Resource;
  onFile: (file: string) => void;
  preferred: AssistantId;
  isReadOnly: boolean;
  onAttach: (file: string, assistant: AssistantId) => void;
};

export function Viewer({
  resource,
  onFile,
  preferred,
  isReadOnly,
  onAttach,
}: ViewerProps) {
  const [isOpen, setIsOpen] = useState(false);
  const pickerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const assistants: AssistantId[] = [
    preferred,
    preferred === 'agent' ? 'claude' : 'agent',
  ];

  useEffect(() => {
    if (!isOpen) {
      return;
    }
    function closeOutside(event: Event) {
      if (
        event.target instanceof Node &&
        !pickerRef.current?.contains(event.target)
      ) {
        setIsOpen(false);
      }
    }
    document.addEventListener('pointerdown', closeOutside);
    document.addEventListener('focusin', closeOutside);
    return () => {
      document.removeEventListener('pointerdown', closeOutside);
      document.removeEventListener('focusin', closeOutside);
    };
  }, [isOpen]);

  return (
    <div className={styles.viewer}>
      <div className={styles.toolbar}>
        <select
          value={resource.file}
          aria-label="자료 선택"
          onChange={(event) => onFile(event.target.value)}
        >
          {RESOURCES.map(({ file, name }) => (
            <option value={file} key={file}>
              {name} · {file}
            </option>
          ))}
        </select>
        <a
          href={'/game-ops/' + resource.file}
          title="원본 다운로드"
          aria-label="원본 다운로드"
          download
        >
          <Download size={16} />
        </a>
        <div
          ref={pickerRef}
          className={styles.picker}
          onKeyDown={(event) => {
            if (event.key === 'Escape' && isOpen) {
              setIsOpen(false);
              triggerRef.current?.focus();
            }
          }}
        >
          <button
            ref={triggerRef}
            disabled={isReadOnly}
            onClick={() => setIsOpen(!isOpen)}
            aria-expanded={isOpen}
          >
            <Paperclip size={15} />
            AI에 첨부
            <ChevronDown size={12} />
          </button>
          {isOpen && (
            <div
              className={styles.destinations}
              role="group"
              aria-label="첨부할 앱 선택"
            >
              {assistants.map((id) => {
                const Icon = SYMBOLS[id];
                return (
                  <button
                    key={id}
                    onClick={() => {
                      setIsOpen(false);
                      onAttach(resource.file, id);
                    }}
                  >
                    <Icon size={16} />
                    {APPS[id]}로 보내기
                    {id === preferred && <small>기본</small>}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
      {resource.file.endsWith('.csv') ? (
        <Table key={resource.file} resource={resource} />
      ) : (
        <pre key={resource.file}>{resource.content}</pre>
      )}
    </div>
  );
}

type FinderProps = {
  work: Work;
  resources: Resource[];
  onFile: (file: string) => void;
  onOpen: (id: AppId) => void;
  isWorkFolder: boolean;
  onFolder: (isWork: boolean) => void;
};

const COLUMNS = [
  ['file', '이름'],
  ['name', '설명'],
  ['bytes', '크기'],
  ['kind', '종류'],
] as const;

function describeFile({ file, name, content }: Resource) {
  const bytes = new TextEncoder().encode(content).length;
  const format = file.endsWith('.csv')
    ? { kind: 'CSV 문서', Icon: FileSpreadsheet, color: '#169654' }
    : file.endsWith('.md')
      ? { kind: 'Markdown', Icon: FileText, color: '#5687bd' }
      : file.endsWith('.html')
        ? { kind: 'HTML 문서', Icon: FileCode2, color: '#006cd9' }
        : { kind: 'JSON 문서', Icon: FileCode2, color: '#dc8322' };
  return { file, name, bytes, ...format };
}

export function Finder({
  work,
  resources,
  onFile,
  onOpen,
  isWorkFolder,
  onFolder,
}: FinderProps) {
  const [query, setQuery] = useState('');
  const [recent, setRecent] = useState<string[]>([]);
  const [isGrid, setIsGrid] = useState(false);
  const [order, setOrder] = useState<{
    field: (typeof COLUMNS)[number][0];
    isReverse: boolean;
  }>({ field: 'file', isReverse: false });
  const [history, setHistory] = useState({ folders: [isWorkFolder], index: 0 });
  const { folders, index } = history;
  const title = isWorkFolder ? '조사 도구' : '동부 광산';

  // Folder changes can also come from a link in another window.
  useEffect(() => {
    setQuery('');
    if (folders[index] !== isWorkFolder) {
      setHistory({
        folders: [...folders.slice(0, index + 1), isWorkFolder],
        index: index + 1,
      });
    }
  }, [isWorkFolder, folders, index]);

  function navigate(next: number) {
    onFolder(folders[next]);
    setHistory({ folders, index: next });
  }

  const files = resources.map(describeFile);
  const outputs = [
    describeFile({ name: '협업 메모', file: 'AGENTS.md', content: work.notes }),
  ];
  if (work.source.trim()) {
    outputs.push(
      describeFile({
        name: '조사 도구',
        file: 'index.html',
        content: work.source,
      }),
    );
  }
  const lastOpened = recent
    .map((file) => [...files, ...outputs].find((doc) => doc.file === file))
    .filter((doc) => doc !== undefined);
  const matches = (isWorkFolder ? outputs : files).filter((doc) =>
    [doc.file, doc.name, doc.kind].some((value) =>
      value.toLowerCase().includes(query.trim().toLowerCase()),
    ),
  );
  matches.sort((left, right) => {
    const diff =
      order.field === 'bytes'
        ? left.bytes - right.bytes
        : left[order.field].localeCompare(right[order.field], 'ko');
    return order.isReverse ? -diff : diff;
  });

  function openDocument(file: string) {
    setRecent((previous) =>
      [file, ...previous.filter((name) => name !== file)].slice(0, 4),
    );
    if (file === 'AGENTS.md' || file === 'index.html') {
      onOpen(file === 'AGENTS.md' ? 'notes' : 'code');
    } else {
      onFile(file);
    }
  }
  return (
    <div className={styles.finder}>
      <nav aria-label="Finder 폴더">
        <strong>즐겨찾기</strong>
        <button aria-pressed={!isWorkFolder} onClick={() => onFolder(false)}>
          <Folder size={17} />
          동부 광산
        </button>
        <button aria-pressed={isWorkFolder} onClick={() => onFolder(true)}>
          <FolderOpen size={17} />
          조사 도구
        </button>
        {lastOpened.length > 0 && (
          <div className={styles.recent}>
            <strong>최근 사용 항목</strong>
            {lastOpened.map(({ file, name, Icon }) => (
              <button
                key={file}
                onClick={() => openDocument(file)}
                title={file}
              >
                <Icon size={15} />
                {name}
              </button>
            ))}
          </div>
        )}
      </nav>
      <div className={styles.list}>
        <div className={styles.controls}>
          <button
            disabled={index === 0}
            onClick={() => navigate(index - 1)}
            aria-label="이전 폴더"
            title="이전 폴더"
          >
            <ChevronLeft size={18} />
          </button>
          <button
            disabled={index === folders.length - 1}
            onClick={() => navigate(index + 1)}
            aria-label="다음 폴더"
            title="다음 폴더"
          >
            <ChevronRight size={18} />
          </button>
          <b>{title}</b>
          <div className={styles.mode}>
            <button
              onClick={() => setIsGrid(true)}
              aria-pressed={isGrid}
              aria-label="아이콘 보기"
              title="아이콘 보기"
            >
              <LayoutGrid size={15} />
            </button>
            <button
              onClick={() => setIsGrid(false)}
              aria-pressed={!isGrid}
              aria-label="목록 보기"
              title="목록 보기"
            >
              <List size={16} />
            </button>
          </div>
          <label className={styles.search}>
            <Search size={14} />
            <input
              type="search"
              placeholder="검색"
              aria-label="파일 검색"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
        </div>
        {!isGrid && (
          <div className={styles.columns}>
            {COLUMNS.map(([field, label]) => {
              const isActive = order.field === field;
              return (
                <button
                  key={field}
                  onClick={() =>
                    setOrder({ field, isReverse: isActive && !order.isReverse })
                  }
                >
                  {label}
                  {isActive &&
                    (order.isReverse ? (
                      <ChevronDown size={13} />
                    ) : (
                      <ChevronUp size={13} />
                    ))}
                </button>
              );
            })}
          </div>
        )}
        <div className={styles.scroll} key={title} data-grid={isGrid}>
          {matches.map(({ file, name, bytes, kind, color, Icon }) => (
            <button
              className={styles.entry}
              key={file}
              draggable={!isWorkFolder}
              onDragStart={(event) =>
                event.dataTransfer.setData('text/plain', file)
              }
              onClick={() => openDocument(file)}
              title={
                name +
                ' · ' +
                file +
                ' · ' +
                bytes.toLocaleString('ko-KR') +
                '바이트'
              }
              aria-label={name + ' ' + file}
              aria-current={file === recent[0] ? 'true' : undefined}
            >
              <span>
                <Icon size={isGrid ? 44 : 17} strokeWidth={1.7} color={color} />
                {file}
              </span>
              <span>{name}</span>
              <span>
                {bytes >= 1000
                  ? (bytes / 1000).toFixed(1) + ' KB'
                  : bytes + ' B'}
              </span>
              <span>{kind}</span>
            </button>
          ))}
          {!matches.length && <p>검색 결과가 없습니다.</p>}
        </div>
        <footer>
          <Folder size={13} color="#2396dc" fill="#7acfef" />
          {title}
          <ChevronRight size={12} />
          <span>{matches.length}개 항목</span>
        </footer>
      </div>
    </div>
  );
}
