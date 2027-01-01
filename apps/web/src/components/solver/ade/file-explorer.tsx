import {
  IconChevronDown,
  IconChevronRight,
  IconFilePlus,
  IconTrash,
} from '@tabler/icons-react';
import { memo, useMemo, useState } from 'react';
import { formatBytes } from '../practice/api';
import { validatePath } from '../practice/workspace-files';
import { useTreeFiles, useWork, useWorkTree } from './ade-context';
import { IconButton } from './buttons';
import { ChangeMark } from './change-mark';
import { FileIcon } from './file-icon';
import { fileKey, parseFileKey } from './file-key';
import { buildTree, type TreeEntry } from './file-tree';
import type { FileChange } from './git-state';
import { activeTab, findPane } from './layout';
import { isDirty } from './open-files';
import { TreeMenu } from './tree-menu';

export const FileExplorer = memo(function FileExplorer() {
  const { files, fileActions, dispatch, isBlocked, attempt, git } = useWork();
  const { tree, list } = useTreeFiles();
  const workTree = useWorkTree(tree);
  const [isAdding, setIsAdding] = useState(false);
  // 저장하지 않은 새 파일도 목록에 보인다.
  const paths = useMemo(() => {
    const known = new Set(list.map((file) => file.path));
    const added = Object.values(files)
      .filter((file) => file.status === 'ready')
      .map((file) => parseFileKey(file.path))
      .filter((file) => file.tree === tree && !known.has(file.path))
      .map((file) => file.path);
    return [...known, ...added];
  }, [list, files, tree]);
  const entries = useMemo(() => buildTree(paths), [paths]);
  const changes = useMemo(
    () => new Map(workTree?.changes.map((file) => [file.path, file])),
    [workTree],
  );
  const bytes = list.reduce((sum, file) => sum + file.size, 0);
  return (
    <>
      <div className="flex h-10 shrink-0 items-center gap-1.5 pr-2.5 pl-2 text-(length:--ade-m)">
        {git.state ? (
          <TreeMenu />
        ) : (
          <span className="pl-2 font-medium">작업 폴더</span>
        )}
        <span
          className="min-w-0 truncate text-(--ade-muted)"
          title={`제출할 수 있는 크기 ${formatBytes(attempt.submissionLimit)}`}
        >
          {list.length}개, {formatBytes(bytes)}
        </span>
        <span className="flex-1" />
        <IconButton
          name="새 파일"
          disabled={isBlocked}
          onClick={() => setIsAdding(true)}
        >
          <IconFilePlus size={16} />
        </IconButton>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-2 pt-0.5 pb-4">
        {isAdding && (
          <NewFile
            paths={paths}
            onCancel={() => setIsAdding(false)}
            onCreate={(path) => {
              setIsAdding(false);
              const key = fileKey(tree, path);
              fileActions.create(key);
              dispatch({ type: 'open', tab: { kind: 'file', id: key } });
            }}
          />
        )}
        {entries.length ? (
          // 워크트리를 바꾸면 접어 둔 폴더도 새로 시작한다.
          <Branch key={tree} entries={entries} depth={0} changes={changes} />
        ) : (
          <p className="px-3 py-7 text-center text-(length:--ade-m) text-(--ade-muted)">
            파일이 없습니다
          </p>
        )}
      </div>
    </>
  );
});

function NewFile({
  paths,
  onCreate,
  onCancel,
}: {
  readonly paths: readonly string[];
  readonly onCreate: (path: string) => void;
  readonly onCancel: () => void;
}) {
  const [path, setPath] = useState('');
  const [problem, setProblem] = useState('');
  const clean = path.trim().replace(/^\/+/, '');
  return (
    <form
      className="mb-1 px-1"
      onSubmit={(event) => {
        event.preventDefault();
        const wrong = validatePath(
          clean,
          paths.map((name) => ({ name, text: '' })),
        );
        if (wrong) {
          setProblem(wrong);
        } else {
          onCreate(clean);
        }
      }}
    >
      <input
        // 버튼을 눌러 연 자리이므로 바로 쓸 수 있게 한다.
        ref={(node) => node?.focus()}
        aria-label="새 파일 경로"
        aria-invalid={problem !== ''}
        placeholder="docs/decisions.md"
        autoComplete="off"
        autoCapitalize="off"
        spellCheck={false}
        value={path}
        onChange={(event) => {
          setPath(event.target.value);
          setProblem('');
        }}
        onBlur={() => {
          if (!clean) {
            onCancel();
          }
        }}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            onCancel();
          }
        }}
        className="w-full rounded-[8px] border border-(--ade-blue) bg-(--ade-bg) px-2 py-1 [font-family:inherit] text-(length:--ade-m) focus-visible:outline-none"
      />
      {problem && (
        <p role="alert" className="mt-1 text-(length:--ade-s) text-(--ade-del)">
          {problem}
        </p>
      )}
    </form>
  );
}

type Changes = ReadonlyMap<string, FileChange>;

function Branch({
  entries,
  depth,
  changes,
}: {
  readonly entries: readonly TreeEntry[];
  readonly depth: number;
  readonly changes: Changes;
}) {
  return (
    <ul>
      {entries.map((entry) =>
        entry.type === 'folder' ? (
          <Folder
            key={entry.path}
            entry={entry}
            depth={depth}
            changes={changes}
          />
        ) : (
          <FileRow
            key={entry.path}
            path={entry.path}
            name={entry.name}
            depth={depth}
            change={changes.get(entry.path)}
          />
        ),
      )}
    </ul>
  );
}

const indent = (depth: number) => ({ paddingLeft: 8 + depth * 16 + 'px' });
const row =
  'flex h-7 w-full min-w-0 items-center gap-1.75 rounded-[7px] pr-2 text-left text-(length:--ade-m)';

function Folder({
  entry,
  depth,
  changes,
}: {
  readonly entry: Extract<TreeEntry, { type: 'folder' }>;
  readonly depth: number;
  readonly changes: Changes;
}) {
  const [isOpen, setIsOpen] = useState(true);
  const Chevron = isOpen ? IconChevronDown : IconChevronRight;
  return (
    <li>
      <button
        type="button"
        aria-expanded={isOpen}
        onClick={() => setIsOpen(!isOpen)}
        style={indent(depth)}
        className={row + ' hover:bg-(--ade-hover)'}
      >
        <Chevron size={14} aria-hidden className="text-(--ade-muted)" />
        <FileIcon path={entry.path} folder={isOpen ? 'open' : 'closed'} />
        <span className="truncate">{entry.name}</span>
      </button>
      {isOpen && (
        <Branch entries={entry.children} depth={depth + 1} changes={changes} />
      )}
    </li>
  );
}

function FileRow({
  path,
  name,
  depth,
  change,
}: {
  readonly path: string;
  readonly name: string;
  readonly depth: number;
  readonly change?: FileChange;
}) {
  const { layout, files, ask, isBlocked } = useWork();
  const { tree, open } = useTreeFiles();
  const key = fileKey(tree, path);
  const shown = activeTab(findPane(layout, layout.focus));
  const isOn = shown?.kind === 'file' && shown.id === key;
  return (
    <li className="group relative">
      <button
        type="button"
        aria-current={isOn}
        onClick={() => open(path)}
        style={indent(depth)}
        className={
          row +
          ' group-focus-within:pr-8 group-hover:pr-8 hover:bg-(--ade-hover) aria-[current=true]:bg-(--ade-hover)'
        }
      >
        <span className="w-3.5 shrink-0" />
        <FileIcon path={path} />
        <span className="min-w-0 flex-1 truncate">{name}</span>
        {isDirty(files[key]) && (
          <span className="size-2 shrink-0 rounded-full bg-(--ade-ink)">
            <span className="visually-hidden">저장하지 않음</span>
          </span>
        )}
        {change && <ChangeMark kind={change.kind} />}
      </button>
      <button
        type="button"
        aria-label={path + ' 지우기'}
        disabled={isBlocked}
        onClick={() => ask({ type: 'delete-file', path: key })}
        className="absolute top-0.5 right-1 grid size-6 place-items-center rounded-[6px] bg-(--ade-hover) text-(--ade-muted) opacity-0 group-hover:opacity-100 hover:bg-(--ade-line-strong) hover:text-(--ade-ink) focus-visible:opacity-100 [@media(hover:none)]:opacity-100"
      >
        <IconTrash size={14} aria-hidden />
      </button>
    </li>
  );
}
