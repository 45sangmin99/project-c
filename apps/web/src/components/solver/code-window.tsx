import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  ChevronRight,
  ChevronDown,
  FileCode2,
  FileSpreadsheet,
  Files,
  Folder,
  FolderOpen,
  GitFork,
  GitBranch,
  FolderGit2,
  Search,
  Settings,
  FilePlus2,
  ChevronsDownUp,
  Lock,
  X,
  PanelLeft,
  Save,
  SquareTerminal,
  Eye,
  AlignLeft,
  CircleX,
  TriangleAlert,
  Hash,
} from 'lucide-react';
import { AppIcon } from './desktop-art';
import { NewFileRow, type FileActions } from './file-tools';
import { DocumentPreview } from './files';
import { ANSWER, type WorkFile, STATEMENT, CRITERIA } from './solver';

const VIEWS = [
  ['탐색기', Files],
  ['검색', Search],
  ['소스 제어', GitFork],
  ['GitHub', FolderGit2],
  ['설정', Settings],
] as const;
type View = (typeof VIEWS)[number][0];
type CodeWindowProps = FileActions & {
  readonly editable: WorkFile[];
  readonly tabs: string[];
  readonly selected: string;
  readonly active: boolean;
  readonly hasError: boolean;
  readonly onCloseTab: (name: string) => void;
  readonly onEdit: (file: WorkFile) => void;
  readonly onGit: () => void;
  readonly workspace?: {
    readonly statement?: string;
    readonly canSave: boolean;
    readonly onSave: () => void;
    readonly onPath: (path: string) => void;
    readonly onPreview: (path: string) => void;
    readonly terminal: (visible: boolean) => ReactNode;
    readonly shellOpen: boolean;
  };
};
function FileSymbol({ name }: { readonly name: string }) {
  if (name.toLowerCase().endsWith('.md'))
    return (
      <b className="shrink-0 font-mono text-[12px] tracking-[-1px] text-[#519aba]">
        M↓
      </b>
    );
  return name.endsWith('.csv') ? (
    <FileSpreadsheet size={14} className="text-[#8dc149]" />
  ) : (
    <FileCode2 size={14} />
  );
}
function fileLabel(name: string) {
  return name.split('/').at(-1);
}
function FolderRow({
  label,
  open,
  onToggle,
  children,
  root = false,
}: {
  readonly label: string;
  readonly open: boolean;
  readonly onToggle: () => void;
  readonly children: ReactNode;
  readonly root?: boolean;
}) {
  const Caret = open ? ChevronDown : ChevronRight;
  const Glyph = open ? FolderOpen : Folder;
  return (
    <>
      <button
        className={
          'flex h-6 w-full items-center gap-1 hover:bg-(--vhover) ' +
          (root ? 'pl-1 font-semibold' : 'pl-3.5')
        }
        aria-expanded={open}
        onClick={onToggle}
      >
        <Caret size={14} />
        {!root && <Glyph size={14} />}
        {label}
      </button>
      {open && children}
    </>
  );
}
export function CodeWindow({
  files,
  editable,
  tabs,
  selected,
  active,
  hasError,
  onOpen,
  onEdit,
  onCreate,
  onGit,
  onCloseTab,
  validatePath,
  workspace,
}: CodeWindowProps) {
  const [view, setView] = useState<View | null>('탐색기');
  const [adding, setAdding] = useState(false);
  const [changingPath, setChangingPath] = useState(false);
  const [folded, setFolded] = useState<string[]>(['개요']);
  const [query, setQuery] = useState('');
  const [preview, setPreview] = useState(false);
  const [shell, setShell] = useState(workspace?.shellOpen ?? false);
  const [light, setLight] = useState(false);
  const [large, setLarge] = useState(false);
  const [position, setPosition] = useState({ row: 1, col: 1 });
  const mainRef = useRef<HTMLDivElement>(null);
  const editorRef = useRef<HTMLTextAreaElement>(null);
  const inkRef = useRef<HTMLPreElement>(null);
  const linesRef = useRef<HTMLPreElement>(null);
  const selectedTabRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const positionsRef = useRef(
    new Map<
      string,
      { start: number; end: number; top: number; left: number }
    >(),
  );
  const file = files.find((entry) => entry.name === selected);
  const canEdit = !!file && editable.includes(file);
  const savedHtml = workspace && /\.html?$/i.test(selected);
  const statement = workspace?.statement;
  const markdown = selected.toLowerCase().endsWith('.md');
  const csv = selected.endsWith('.csv');
  const rows = file?.text.split('\n') ?? [];
  // 실행기 파일은 최대 2MB다. 긴 문서는 줄별 DOM을 복제하지 않고 원문으로 편집한다.
  const plain =
    !!workspace && (rows.length > 3000 || (file?.text.length ?? 0) > 200000);
  const remote = !!workspace;
  const directories = [
    ...new Set(
      files
        .filter((f) => f.name.includes('/'))
        .map((f) => f.name.split('/')[0]),
    ),
  ];
  function toggleFolder(label: string) {
    setFolded((current) =>
      current.includes(label)
        ? current.filter((x) => x !== label)
        : [...current, label],
    );
  }
  function focusSearch() {
    setView('검색');
    requestAnimationFrame(() => searchRef.current?.focus());
  }
  function togglePanel() {
    setView((current) => (current ? null : '탐색기'));
  }
  function syncScroll() {
    const input = editorRef.current;
    if (input && inkRef.current && linesRef.current) {
      inkRef.current.scrollTop = input.scrollTop;
      inkRef.current.scrollLeft = input.scrollLeft;
      linesRef.current.scrollTop = input.scrollTop;
    }
  }
  function setCaret() {
    const input = editorRef.current;
    if (!input) return;
    const before = input.value.slice(0, input.selectionStart).split('\n');
    setPosition({ row: before.length, col: (before.at(-1)?.length ?? 0) + 1 });
  }
  useLayoutEffect(() => {
    setChangingPath(false);
    setPreview(
      selected === STATEMENT || selected === CRITERIA || selected === statement,
    );
    const input = editorRef.current;
    if (!input) return;
    const pos = positionsRef.current.get(selected);
    input.setSelectionRange(pos?.start ?? 0, pos?.end ?? 0);
    input.scrollTop = pos?.top ?? 0;
    input.scrollLeft = pos?.left ?? 0;
    setCaret();
    syncScroll();
    selectedTabRef.current?.scrollIntoView({
      block: 'nearest',
      inline: 'nearest',
    });
    if ((mainRef.current?.clientWidth ?? 500) < 470) setView(null);
    if (canEdit) input.focus({ preventScroll: true });
    return () => {
      positionsRef.current.set(selected, {
        start: input.selectionStart,
        end: input.selectionEnd,
        top: input.scrollTop,
        left: input.scrollLeft,
      });
    };
  }, [selected, canEdit, statement]);
  useLayoutEffect(syncScroll, [file?.text, preview, large]);
  useEffect(() => {
    const main = mainRef.current;
    if (!remote || !main) return;
    let narrow = false;
    const observer = new ResizeObserver(([entry]) => {
      const next = entry.contentRect.width < 470;
      if (next && !narrow) setView(null);
      narrow = next;
    });
    observer.observe(main);
    return () => observer.disconnect();
  }, [remote]);
  useEffect(() => {
    if (!active) return;
    function keydown(e: KeyboardEvent) {
      if (
        e.defaultPrevented ||
        (e.target instanceof Element && !!e.target.closest('.xterm')) ||
        e.isComposing ||
        document.querySelector('dialog[open]')
      )
        return;
      const key = e.key.toLowerCase();
      if (e.metaKey || e.ctrlKey) {
        if (key === 'b') {
          e.preventDefault();
          togglePanel();
        }
        if (key === 'p' || (e.shiftKey && key === 'f')) {
          e.preventDefault();
          focusSearch();
        }
        if (key === 's') {
          e.preventDefault();
          if (workspace && e.shiftKey && selected) setChangingPath(true);
          else if (workspace?.canSave) workspace.onSave();
        }
        if (key === '`' && workspace) {
          e.preventDefault();
          setShell((open) => !open);
        }
      }
      if (key === 'escape' && view) {
        e.preventDefault();
        setView(null);
      }
    }
    window.addEventListener('keydown', keydown);
    return () => window.removeEventListener('keydown', keydown);
  }, [active, view, workspace, selected]);
  function open(name: string) {
    onOpen(name);
    if ((mainRef.current?.clientWidth ?? 500) < 470) setView(null);
  }
  function fileRow(entry: WorkFile, nested = false) {
    const { name } = entry;
    return (
      <button
        key={name}
        title={name}
        aria-current={name === selected}
        onClick={() => open(name)}
        className={
          'flex h-6 w-full items-center gap-1.5 pr-2 text-left hover:bg-(--vhover) aria-current:bg-(--vsel) ' +
          (nested ? 'pl-[35px]' : 'pl-[22px]')
        }
      >
        <FileSymbol name={name} />
        <span className="truncate">
          {nested ? name.slice(name.indexOf('/') + 1) : fileLabel(name)}
        </span>
        {!editable.includes(entry) ? (
          <Lock size={11} className="ml-auto text-(--vquiet)" />
        ) : (
          (entry.modified ?? !!entry.text) && (
            <span className="ml-auto text-[10px] text-[#d3a565]">M</span>
          )
        )}
      </button>
    );
  }
  function filesPanel() {
    return (
      <>
        <div className="min-h-0 flex-1 overflow-auto">
          <FolderRow
            label="프로젝트"
            root
            open={!folded.includes('프로젝트')}
            onToggle={() => toggleFolder('프로젝트')}
          >
            {(workspace ? directories : ['문제 자료', ...directories]).map(
              (label) => (
                <FolderRow
                  key={label}
                  label={label}
                  open={!folded.includes(label)}
                  onToggle={() => toggleFolder(label)}
                >
                  {files
                    .filter((f) =>
                      !workspace && label === '문제 자료'
                        ? !editable.includes(f) && !f.name.includes('/')
                        : f.name.startsWith(label + '/'),
                    )
                    .map((f) => fileRow(f, true))}
                </FolderRow>
              ),
            )}
            {adding && (
              <NewFileRow
                files={files}
                onCancel={() => setAdding(false)}
                onCreate={onCreate}
                variant="vsc"
                validatePath={validatePath}
              />
            )}
            {editable
              .filter((f) => !f.name.includes('/'))
              .map((f) => fileRow(f))}
          </FolderRow>
        </div>
        <div className="max-h-1/3 overflow-auto border-t border-(--vline)">
          <FolderRow
            root
            label="개요"
            open={!folded.includes('개요')}
            onToggle={() => toggleFolder('개요')}
          >
            {rows.some((line) => /^#+ /.test(line)) ? (
              rows.map(
                (line, i) =>
                  /^#+ /.test(line) && (
                    <button
                      key={i}
                      className="flex h-6 w-full items-center gap-1 pl-4 hover:bg-(--vhover)"
                      onClick={() => {
                        setPreview(false);
                        requestAnimationFrame(() => {
                          const editor = editorRef.current;
                          if (!editor) return;
                          const start = rows
                            .slice(0, i)
                            .reduce((len, next) => len + next.length + 1, 0);
                          editor.focus();
                          editor.setSelectionRange(start, start);
                          editor.scrollTop = Math.max(
                            0,
                            i *
                              parseFloat(getComputedStyle(editor).lineHeight) -
                              30,
                          );
                          setCaret();
                        });
                      }}
                    >
                      <Hash size={12} />
                      <span className="truncate">
                        {line.replace(/^#+ /, '')}
                      </span>
                    </button>
                  ),
              )
            ) : (
              <p className="p-2 text-(--vquiet)">표시할 기호가 없습니다.</p>
            )}
          </FolderRow>
        </div>
      </>
    );
  }
  const results = files.filter((f) =>
    (f.name + ' ' + f.text).toLowerCase().includes(query.toLowerCase().trim()),
  );
  const changed = editable.filter((f) => f.modified ?? !!f.text);
  const codeStyle =
    'absolute inset-0 m-0 block h-full w-full overflow-auto whitespace-pre border-0 bg-transparent py-2 pr-3 pl-0 font-mono [font-size:inherit] [font-weight:inherit] leading-[1.7] tracking-normal [tab-size:2] [scrollbar-gutter:stable] [font-variant-ligatures:none]';
  return (
    <div
      className={
        'flex min-h-0 flex-1 flex-col text-[12px] tracking-normal text-(--vit) ' +
        (light
          ? '[--vbase:#fff] [--vpanel:#f8f8f8] [--vit:#252628] [--vquiet:#737377] [--vline:#ddd] [--vhover:#eaeaea] [--vsel:#d9e8fe] [--vlink:#1963aa]'
          : '[--vbase:#1f1f1f] [--vpanel:#181818] [--vit:#d4d4d4] [--vquiet:#a4a5ab] [--vline:#303030] [--vhover:#2a2d2e] [--vsel:#37373d] [--vlink:#60b4eb]')
      }
    >
      <button
        onClick={focusSearch}
        className="absolute top-[5px] left-1/2 z-1 flex h-[22px] w-[42%] max-w-[465px] -translate-x-1/2 items-center justify-center gap-1.5 rounded-panel border border-[#525252] bg-[#303031] text-[11.5px] text-[#ccc]"
      >
        <Search size={12} />
        프로젝트
      </button>
      <button
        className="absolute top-1 right-2 z-1 p-1 text-[#bbb]"
        title="사이드바 전환"
        aria-label="사이드바 전환"
        aria-expanded={!!view}
        onClick={togglePanel}
      >
        <PanelLeft size={16} />
      </button>
      <div className="relative flex min-h-0 flex-1 bg-(--vbase)" ref={mainRef}>
        <div
          role="group"
          aria-label="VS Code 작업 도구"
          className="flex w-10 shrink-0 flex-col border-r border-(--vline) bg-(--vpanel) @[815px]:w-12"
        >
          {VIEWS.map(([name, Icon]) => (
            <button
              key={name}
              aria-label={name}
              title={name}
              aria-pressed={view === name}
              className="grid h-10 shrink-0 place-items-center border-l-2 border-transparent text-(--vquiet) last:mt-auto hover:text-(--vit) aria-pressed:border-[#0078d4] aria-pressed:text-(--vit) @[815px]:h-12"
              onClick={() => {
                if (name === 'GitHub') onGit();
                else setView(view === name ? null : name);
              }}
            >
              <Icon size={22} strokeWidth={1.55} />
            </button>
          ))}
        </div>
        {view && (
          <aside
            aria-label="VS Code 사이드 패널"
            className="flex w-[clamp(156px,24cqw,256px)] shrink-0 flex-col overflow-hidden border-r border-(--vline) bg-(--vpanel) @max-[470px]:absolute @max-[470px]:inset-y-0 @max-[470px]:left-10 @max-[470px]:z-2 @max-[470px]:w-[65%]"
          >
            <div className="flex h-8 shrink-0 items-center gap-2 pr-2 pl-3.5 text-[11px]">
              <span className="mr-auto">{view}</span>
              {view === '탐색기' && (
                <>
                  <button
                    title="새 파일"
                    aria-label="새 파일"
                    onClick={() => {
                      setAdding(true);
                      setFolded(folded.filter((name) => name !== '프로젝트'));
                    }}
                  >
                    <FilePlus2 size={15} />
                  </button>
                  <button
                    title="폴더 모두 접기 또는 펼치기"
                    aria-label="폴더 모두 접기 또는 펼치기"
                    onClick={() =>
                      setFolded(
                        folded.includes('문제 자료')
                          ? ['개요']
                          : ['문제 자료', '개요', ...directories],
                      )
                    }
                  >
                    <ChevronsDownUp size={15} />
                  </button>
                </>
              )}
            </div>
            {view === '탐색기' && filesPanel()}
            {view === '검색' && (
              <>
                <input
                  type="search"
                  className="mx-2 mb-2 min-w-0 border border-(--vline) bg-(--vhover) p-1 text-(--vit)"
                  aria-label="프로젝트 검색"
                  ref={searchRef}
                  autoFocus
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="검색"
                  onKeyDown={(e) => {
                    if (
                      e.key === 'Enter' &&
                      !e.nativeEvent.isComposing &&
                      results.length
                    )
                      open(results[0].name);
                  }}
                />
                <div className="overflow-auto">
                  {results.map((f) => fileRow(f))}
                  {!results.length && (
                    <p className="p-2">검색 결과가 없습니다.</p>
                  )}
                </div>
              </>
            )}
            {view === '소스 제어' && (
              <>
                <div className="flex-1 overflow-auto">
                  <p className="px-3 py-1">변경 사항 · {changed.length}</p>
                  {changed.map((f) => fileRow(f))}
                </div>
                <button className="p-2" onClick={onGit}>
                  GitHub에서 보기
                </button>
              </>
            )}
            {view === '설정' && (
              <div className="grid gap-3 p-3">
                <button
                  className="flex items-center gap-2"
                  onClick={() => setLight(!light)}
                >
                  <Eye size={14} />색 테마 전환
                </button>
                <button
                  className="flex items-center gap-2"
                  onClick={() => setLarge(!large)}
                >
                  <AlignLeft size={14} />
                  글자 크기 전환
                </button>
              </div>
            )}
          </aside>
        )}
        <section
          aria-label="VS Code 편집기"
          className="flex min-w-0 flex-1 flex-col"
        >
          <div className="flex h-[34px] shrink-0 items-center border-b border-(--vline) bg-(--vpanel)">
            <div className="flex flex-1 self-stretch overflow-x-auto [scrollbar-width:none]">
              {tabs.map((name) => (
                <div
                  key={name}
                  ref={name === selected ? selectedTabRef : undefined}
                  className={
                    'group flex shrink-0 items-center gap-2 border-t border-r border-r-(--vline) pr-1.5 pl-2.5 ' +
                    (name === selected
                      ? 'border-t-[#0078d4] bg-(--vbase)'
                      : 'border-t-transparent text-(--vquiet)')
                  }
                >
                  <button
                    aria-current={selected === name}
                    onClick={() => open(name)}
                    className="flex max-w-[150px] items-center gap-1.5"
                  >
                    <FileSymbol name={name} />
                    <span className="truncate">{fileLabel(name)}</span>
                  </button>
                  <button
                    aria-label={name + ' 탭 닫기'}
                    className="rounded-small p-0.5 hover:bg-(--vsel)"
                    onClick={() => onCloseTab(name)}
                  >
                    <X size={13} />
                  </button>
                </div>
              ))}
            </div>
            {workspace && (
              <>
                <button
                  className="px-2 py-1.5 disabled:opacity-40"
                  title="저장 (⌘/Ctrl S)"
                  aria-label="저장"
                  disabled={!workspace.canSave}
                  onClick={workspace.onSave}
                >
                  <Save size={15} />
                </button>
                <button
                  className="px-2 py-1.5 aria-pressed:text-(--vlink)"
                  title="터미널"
                  aria-label="터미널"
                  aria-pressed={shell}
                  onClick={() => {
                    if ((mainRef.current?.clientWidth ?? 500) < 470)
                      setView(null);
                    setShell(!shell);
                  }}
                >
                  <SquareTerminal size={16} />
                </button>
              </>
            )}
            {file && (
              <button
                className="px-2.5 disabled:opacity-40"
                disabled={savedHtml && file.modified}
                onClick={() =>
                  savedHtml
                    ? workspace.onPreview(selected)
                    : setPreview(!preview)
                }
                title={preview ? '원본 보기' : '미리보기'}
                aria-label={preview ? '원본 보기' : '미리보기'}
              >
                {preview ? <FileCode2 size={16} /> : <Eye size={16} />}
              </button>
            )}
          </div>
          {!file ? (
            <div className="m-auto grid justify-items-center gap-3">
              <AppIcon app="vsc" size={54} />
              <button onClick={focusSearch}>파일 열기　⌘ / Ctrl P</button>
            </div>
          ) : (
            <>
              <div className="flex h-6 shrink-0 items-center gap-1.5 px-3 text-[11px] text-(--vquiet)">
                {!canEdit && (
                  <>
                    {selected.split('/').length > 1
                      ? selected.split('/')[0]
                      : '문제 자료'}
                    <ChevronRight size={12} />
                  </>
                )}
                <FileSymbol name={selected} />
                {workspace && changingPath ? (
                  <NewFileRow
                    variant="vsc"
                    files={files}
                    validatePath={validatePath}
                    onCreate={workspace.onPath}
                    onCancel={() => setChangingPath(false)}
                  />
                ) : workspace ? (
                  <button
                    title="다른 이름으로 저장할 경로 선택"
                    aria-label="파일 경로"
                    onClick={() => setChangingPath(true)}
                    className="truncate hover:text-(--vit)"
                  >
                    {selected}
                  </button>
                ) : (
                  <span className="truncate">{fileLabel(selected)}</span>
                )}
                {!canEdit && <Lock size={12} />}
              </div>
              {preview && (
                <article className="min-h-0 flex-1 overflow-auto p-5 text-[14px] leading-relaxed [&_h2]:mb-3 [&_h2]:text-[19px] [&_h2]:text-inherit [&_h3]:mt-4 [&_h3]:text-[16px] [&_h3]:text-inherit">
                  <DocumentPreview file={file} />
                </article>
              )}
              <div
                hidden={preview}
                className={
                  (preview ? 'hidden ' : 'flex ') +
                  'min-h-0 flex-1 font-mono leading-[1.7] ' +
                  (large ? 'text-[15px]' : 'text-[12px] @[815px]:text-[14px]')
                }
              >
                <pre
                  className="w-11 shrink-0 overflow-hidden py-2 pr-3 text-right font-[inherit] text-(--vquiet) select-none"
                  aria-hidden="true"
                  hidden={plain}
                  ref={linesRef}
                >
                  {!plain &&
                    rows.map((_, i) => (
                      <span
                        className={
                          position.row === i + 1
                            ? 'block text-(--vit)'
                            : 'block'
                        }
                        key={i}
                      >
                        {i + 1}
                      </span>
                    ))}
                </pre>
                <div className="relative min-w-0 flex-1">
                  <pre
                    ref={inkRef}
                    hidden={plain}
                    aria-hidden="true"
                    className={
                      codeStyle +
                      ' pointer-events-none select-none [scrollbar-color:transparent_transparent]'
                    }
                  >
                    {!plain &&
                      rows.map((line, i) => (
                        <span
                          key={i}
                          className={
                            'block w-max min-w-full ' +
                            (position.row === i + 1 ? 'bg-(--vhover) ' : '') +
                            ((markdown && line.startsWith('#')) ||
                            (csv && i === 0)
                              ? 'text-(--vlink)'
                              : '')
                          }
                        >
                          {line || ' '}
                        </span>
                      ))}
                  </pre>
                  <textarea
                    key={selected}
                    ref={editorRef}
                    aria-label={
                      selected === ANSWER ? '답안' : selected + ' 편집기'
                    }
                    value={file.text}
                    readOnly={!canEdit}
                    spellCheck={false}
                    autoCapitalize="off"
                    maxLength={workspace ? 2 * 1024 * 1024 : 200000}
                    wrap="off"
                    className={
                      codeStyle +
                      ' resize-none caret-(--vit) outline-none focus:outline-none selection:bg-[#2878cc66]' +
                      (plain
                        ? ' px-3 text-(--vit)'
                        : ' text-transparent selection:text-transparent')
                    }
                    onScroll={syncScroll}
                    onClick={setCaret}
                    onKeyUp={setCaret}
                    onSelect={setCaret}
                    onChange={(e) => {
                      if (canEdit) {
                        onEdit({ name: selected, text: e.target.value });
                        setCaret();
                      }
                    }}
                  />
                </div>
              </div>
            </>
          )}
          {workspace && (
            <div
              className={
                shell
                  ? 'flex h-2/5 min-h-28 flex-col border-t border-(--vline)'
                  : 'hidden'
              }
            >
              {workspace.terminal(shell)}
            </div>
          )}
        </section>
      </div>
      <div className="flex h-[22px] shrink-0 items-center gap-3 overflow-hidden border-t border-(--vline) bg-(--vpanel) pr-3 text-[10.5px] whitespace-nowrap">
        <button
          className="flex h-full items-center gap-1 bg-[#007acc] px-2 text-white"
          onClick={onGit}
        >
          <GitBranch size={12} />
          main
        </button>
        <span className="flex items-center gap-1 @max-[470px]:hidden">
          <CircleX size={12} />0 <TriangleAlert size={12} />0
        </span>
        <span className="ml-auto">
          {file &&
            (workspace
              ? file.modified
                ? '미저장'
                : '저장됨'
              : canEdit
                ? hasError
                  ? '임시 저장'
                  : '자동 저장됨'
                : '읽기 전용')}
        </span>
        {file && !preview && (
          <span>
            Ln {position.row}, Col {position.col}
          </span>
        )}
        <span className="@max-[470px]:hidden">UTF-8</span>
        <span>
          {markdown
            ? 'Markdown'
            : csv
              ? 'CSV'
              : selected.split('.').at(-1)?.toUpperCase()}
        </span>
      </div>
    </div>
  );
}
