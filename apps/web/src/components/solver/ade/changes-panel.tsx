import {
  IconAlertTriangle,
  IconArrowRight,
  IconChevronDown,
  IconChevronRight,
  IconGitMerge,
} from '@tabler/icons-react';
import { useMemo, useState } from 'react';
import { useWork, useWorkTree } from './ade-context';
import { TextButton } from './buttons';
import { ChangeMark } from './change-mark';
import { CommitLog } from './commit-log';
import { ChangeCount } from './diff-view';
import { FileIcon } from './file-icon';
import { changeKey, parseChangeKey } from './file-key';
import { buildTree, type TreeEntry } from './file-tree';
import { type FileChange, MAIN, sumChanges } from './git-state';
import { GitFailure } from './use-git';
import { activeTab, findPane } from './layout';
import { MenuButton } from './menu-button';
import { TreeMenu } from './tree-menu';

/** 커밋할 파일을 고르고, main과 견주고, 합친다. */
export function ChangesPanel() {
  const { git, tree: id, ask, dispatch, isBlocked } = useWork();
  const tree = useWorkTree(id);
  const [base, setBase] = useState<'head' | 'main'>('head');
  // 워크트리마다 커밋에서 뺄 파일. 새로 바뀐 파일은 넣는 것으로 본다.
  const [skipped, setSkipped] = useState<
    Readonly<Record<string, ReadonlySet<string>>>
  >({});
  const [messages, setMessages] = useState<Readonly<Record<string, string>>>(
    {},
  );
  const [status, setStatus] = useState<{
    readonly isBusy: boolean;
    readonly error?: string;
  }>({ isBusy: false });
  if (!git.state || !tree) {
    return (
      <p className="p-6 text-center text-(length:--ade-m) text-(--ade-muted)">
        저장소를 읽고 있습니다
      </p>
    );
  }
  const { branch } = tree;
  const isAway = branch !== MAIN;
  const isMainBase = isAway && base === 'main' && tree.fromMain !== undefined;
  const files = isMainBase ? (tree.fromMain ?? []) : tree.changes;
  const skip = skipped[id] ?? new Set<string>();
  const picked = tree.changes.filter((file) => !skip.has(file.path));
  const isPicking = !isMainBase && files.length > 0;
  const message = messages[id] ?? '';
  const merge = git.state.merges.find((item) => item.branch === branch);
  const total = sumChanges(files);
  const pick = (paths: readonly string[], isPicked: boolean) =>
    setSkipped((all) => {
      const next = new Set(skip);
      for (const path of paths) {
        if (isPicked) {
          next.delete(path);
        } else {
          next.add(path);
        }
      }
      return { ...all, [id]: next };
    });
  const canCommit =
    picked.length > 0 && !!message.trim() && !status.isBusy && !isBlocked;
  async function commit() {
    if (!canCommit) {
      return;
    }
    setStatus({ isBusy: true });
    try {
      await git.commit(
        id,
        message.trim(),
        picked.map((file) => file.path),
      );
      setMessages((all) => ({ ...all, [id]: '' }));
      setSkipped((all) => ({ ...all, [id]: new Set() }));
      setStatus({ isBusy: false });
    } catch (error) {
      setStatus({
        isBusy: false,
        error:
          error instanceof GitFailure
            ? error.message
            : '커밋하지 못했습니다. 다시 시도해 주세요.',
      });
    }
  }
  return (
    <>
      <div className="flex h-10 shrink-0 items-center gap-1.5 border-b border-(--ade-line) px-2 text-(length:--ade-m)">
        <TreeMenu isBranch />
        {isAway && (
          <>
            <IconArrowRight
              size={14}
              aria-hidden
              className="text-(--ade-muted)"
            />
            <span className="shrink-0">main</span>
          </>
        )}
        <span className="flex-1" />
        {merge && merge.conflicts > 0 ? (
          <TextButton
            look="line"
            className="border-(--ade-warn-line)! text-(--ade-warn)"
            onClick={() =>
              dispatch({
                type: 'open',
                tab: { kind: 'merge', id: merge.branch },
              })
            }
          >
            <IconAlertTriangle size={14} aria-hidden />
            충돌 {merge.conflicts}곳
          </TextButton>
        ) : (
          merge &&
          merge.files > 0 && (
            <TextButton
              look="line"
              disabled={isBlocked}
              onClick={() => ask({ type: 'merge', branch: merge.branch })}
            >
              <IconGitMerge size={14} aria-hidden />
              합치기
            </TextButton>
          )
        )}
      </div>
      <div className="flex h-10 shrink-0 items-center gap-2 border-b border-(--ade-line) pr-4 pl-4 text-(length:--ade-m)">
        {isPicking && (
          <PickBox
            label="모두 커밋에 넣기"
            files={files}
            skip={skip}
            onPick={pick}
          />
        )}
        {isAway ? (
          <MenuButton
            name="비교 기준"
            className="-ml-1 inline-flex h-7.5 items-center gap-1.5 rounded-[8px] px-1.5 hover:bg-(--ade-hover) aria-expanded:bg-(--ade-hover)"
            entries={[
              {
                label: '커밋 전',
                note: '마지막 커밋 뒤에 고친 내용',
                isOn: !isMainBase,
                onSelect: () => setBase('head'),
              },
              {
                label: 'main과 비교',
                note: '이 브랜치에서 고친 전체 내용',
                isOn: isMainBase,
                onSelect: () => setBase('main'),
              },
            ]}
          >
            {isMainBase ? 'main과 비교' : '커밋 전'}
            <IconChevronDown size={14} aria-hidden />
          </MenuButton>
        ) : (
          <span>커밋 전</span>
        )}
        <span className="flex-1" />
        {files.length > 0 && <ChangeCount {...total} />}
      </div>
      <div className="min-h-16 flex-1 overflow-y-auto px-2 py-1.5">
        {files.length ? (
          <ChangeTree
            files={files}
            tree={id}
            from={isMainBase ? 'main' : 'head'}
            picking={isPicking ? { skip, onPick: pick } : undefined}
          />
        ) : (
          <p className="px-4 py-7 text-center text-(length:--ade-m) text-(--ade-muted)">
            {isMainBase
              ? 'main과 다른 파일이 없습니다'
              : '커밋할 변경이 없습니다'}
          </p>
        )}
      </div>
      {isPicking && (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            commit().catch(reportError);
          }}
          className="mx-3 mb-3 shrink-0 rounded-[14px] border border-(--ade-line-strong) bg-(--ade-bg) focus-within:border-(--ade-muted)"
        >
          <textarea
            aria-label="커밋 메시지"
            placeholder="커밋 메시지"
            rows={1}
            maxLength={4000}
            value={message}
            onChange={(event) =>
              setMessages((all) => ({ ...all, [id]: event.target.value }))
            }
            onKeyDown={(event) => {
              if (
                event.key === 'Enter' &&
                (event.metaKey || event.ctrlKey) &&
                !event.nativeEvent.isComposing
              ) {
                event.preventDefault();
                commit().catch(reportError);
              }
            }}
            className="block field-sizing-content max-h-32 w-full resize-none border-0 bg-transparent px-3.5 pt-2.5 [font-family:inherit] text-(length:--ade-m) leading-[1.6] placeholder:text-(--ade-muted) focus-visible:outline-none"
          />
          {status.error && (
            <p
              role="alert"
              className="px-3.5 text-(length:--ade-s) text-(--ade-del)"
            >
              {status.error}
            </p>
          )}
          <footer className="flex items-center gap-2 py-1.5 pr-1.5 pl-3.5 text-(length:--ade-s) text-(--ade-muted)">
            <span role="status" className="min-w-0 flex-1 truncate">
              {picked.length === files.length
                ? `파일 ${files.length}개`
                : `파일 ${files.length}개 가운데 ${picked.length}개`}
            </span>
            <TextButton
              look="solid"
              type="submit"
              disabled={!canCommit}
              data-tip="커밋"
              data-tip-text="체크한 파일을 커밋합니다."
              data-tip-keys="⌘Enter"
            >
              {status.isBusy ? '커밋하는 중' : '커밋'}
            </TextButton>
          </footer>
        </form>
      )}
      <CommitLog tree={tree} />
    </>
  );
}

interface Picking {
  readonly skip: ReadonlySet<string>;
  readonly onPick: (paths: readonly string[], isPicked: boolean) => void;
}

function PickBox({
  label,
  files,
  skip,
  onPick,
}: {
  readonly label: string;
  readonly files: readonly { readonly path: string }[];
} & Picking) {
  const count = files.filter((file) => !skip.has(file.path)).length;
  return (
    <input
      type="checkbox"
      aria-label={label}
      checked={count === files.length}
      ref={(node) => {
        if (node) {
          node.indeterminate = count > 0 && count < files.length;
        }
      }}
      onChange={(event) =>
        onPick(
          files.map((file) => file.path),
          event.target.checked,
        )
      }
      className="m-0! size-3.75! shrink-0"
    />
  );
}

interface ChangeTreeProps {
  readonly files: readonly FileChange[];
  readonly tree: string;
  readonly from: string;
  /** 넣으면 줄 앞에 커밋에 넣을지 고르는 칸을 둔다. */
  readonly picking?: Picking;
}

/** 바뀐 파일만 모은 나무. 폴더가 하나씩만 이어지면 한 줄로 합친다. */
export function ChangeTree({ files, tree, from, picking }: ChangeTreeProps) {
  const byPath = useMemo(
    () => new Map(files.map((file) => [file.path, file])),
    [files],
  );
  const entries = useMemo(
    () => buildTree(files.map((file) => file.path)),
    [files],
  );
  return (
    <Rows
      entries={entries}
      depth={0}
      context={{ byPath, tree, from, picking }}
    />
  );
}

interface RowsContext {
  readonly byPath: ReadonlyMap<string, FileChange>;
  readonly tree: string;
  readonly from: string;
  readonly picking?: Picking;
}

function filesIn(
  entry: TreeEntry,
  byPath: RowsContext['byPath'],
): readonly FileChange[] {
  if (entry.type === 'folder') {
    return entry.children.flatMap((child) => filesIn(child, byPath));
  }
  const file = byPath.get(entry.path);
  return file ? [file] : [];
}

function Rows({
  entries,
  depth,
  context,
}: {
  readonly entries: readonly TreeEntry[];
  readonly depth: number;
  readonly context: RowsContext;
}) {
  return (
    <ul>
      {entries.map((entry) =>
        entry.type === 'folder' ? (
          <FolderRow
            key={entry.path}
            entry={entry}
            depth={depth}
            context={context}
          />
        ) : (
          <FileRow
            key={entry.path}
            entry={entry}
            depth={depth}
            context={context}
          />
        ),
      )}
    </ul>
  );
}

const line =
  'flex h-7 min-w-0 flex-1 items-center gap-1.75 rounded-[7px] pr-2 text-left text-(length:--ade-m) hover:bg-(--ade-hover)';
const indent = (depth: number) => ({ paddingLeft: 6 + depth * 14 + 'px' });

function FolderRow({
  entry,
  depth,
  context,
}: {
  readonly entry: Extract<TreeEntry, { type: 'folder' }>;
  readonly depth: number;
  readonly context: RowsContext;
}) {
  const [isOpen, setIsOpen] = useState(true);
  let folder = entry;
  let { name } = entry;
  for (;;) {
    const [only, ...others] = folder.children;
    if (others.length || only?.type !== 'folder') {
      break;
    }
    folder = only;
    name += '/' + only.name;
  }
  const files = filesIn(folder, context.byPath);
  const Chevron = isOpen ? IconChevronDown : IconChevronRight;
  return (
    <li>
      <div className="flex items-center gap-1.5 pl-2">
        {context.picking && (
          <PickBox
            label={folder.path + ' 커밋에 넣기'}
            files={files}
            {...context.picking}
          />
        )}
        <button
          type="button"
          aria-expanded={isOpen}
          onClick={() => setIsOpen(!isOpen)}
          style={indent(depth)}
          className={line}
        >
          <Chevron size={14} aria-hidden className="text-(--ade-muted)" />
          <span className="min-w-0 flex-1 truncate">{name}</span>
          <span className="text-(length:--ade-s)">
            <ChangeCount {...sumChanges(files)} />
          </span>
          <span className="w-3.5" />
        </button>
      </div>
      {isOpen && (
        <Rows entries={folder.children} depth={depth + 1} context={context} />
      )}
    </li>
  );
}

function FileRow({
  entry,
  depth,
  context: { byPath, tree, from, picking },
}: {
  readonly entry: Extract<TreeEntry, { type: 'file' }>;
  readonly depth: number;
  readonly context: RowsContext;
}) {
  const { dispatch, layout } = useWork();
  const file = byPath.get(entry.path);
  if (!file) {
    return null;
  }
  const id = changeKey({ tree, from, path: file.path });
  const shown = activeTab(findPane(layout, layout.focus));
  const isOn =
    shown?.kind === 'change' && changeKey(parseChangeKey(shown.id)) === id;
  return (
    <li className="flex items-center gap-1.5 pl-2">
      {picking && (
        <PickBox
          label={file.path + ' 커밋에 넣기'}
          files={[file]}
          {...picking}
        />
      )}
      <button
        type="button"
        aria-current={isOn}
        onClick={() => dispatch({ type: 'open', tab: { kind: 'change', id } })}
        style={indent(depth)}
        className={line + ' aria-[current=true]:bg-(--ade-hover)'}
      >
        <FileIcon path={file.path} />
        <span className="min-w-0 flex-1 truncate">{entry.name}</span>
        <span className="text-(length:--ade-s)">
          {file.isBinary ? (
            <span className="text-(--ade-muted)">글 아님</span>
          ) : (
            <ChangeCount added={file.added} removed={file.removed} />
          )}
        </span>
        <ChangeMark kind={file.kind} />
      </button>
    </li>
  );
}
