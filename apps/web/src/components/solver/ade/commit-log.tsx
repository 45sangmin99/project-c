import { IconChevronDown, IconChevronRight } from '@tabler/icons-react';
import { type CSSProperties, useEffect, useMemo, useState } from 'react';
import { useWork } from './ade-context';
import { ChangeTree } from './changes-panel';
import {
  countLanes,
  findAncestors,
  type GraphRow,
  layGraph,
} from './commit-graph';
import {
  type FileChange,
  type GitState,
  MAIN,
  type WorkTree,
} from './git-state';
import { joinClasses } from './join-classes';

const LANE = 14;
const ROW = 28;
const MIN_HEIGHT = 76;
const x = (lane: number) => lane * LANE + 9;
const color = (lane: number) => `var(--ade-lane-${lane % 5})`;

/** 모든 브랜치의 커밋을 한 그래프에 그린다. main은 늘 맨 왼쪽 줄기다. */
export function CommitLog({ tree }: { readonly tree: WorkTree }) {
  const { git } = useWork();
  const [isOpen, setIsOpen] = useState(true);
  const [height, setHeight] = useState<number | null>(null);
  const state = git.state;
  const rows = useMemo(
    () =>
      state
        ? layGraph(
            state.commits,
            state.branches.find((branch) => branch.name === MAIN)?.tip,
          )
        : [],
    [state],
  );
  const mine = useMemo(
    () => findAncestors(state?.commits ?? [], tree.head),
    [state, tree.head],
  );
  if (!state) {
    return null;
  }
  const width = countLanes(rows) * LANE + 4;
  const resize = (next: number) =>
    setHeight(
      Math.round(
        Math.min(Math.max(next, MIN_HEIGHT), window.innerHeight * 0.6),
      ),
    );
  const Chevron = isOpen ? IconChevronDown : IconChevronRight;
  return (
    <section
      aria-label="커밋 기록"
      style={isOpen ? { height: height ?? 'min(34%, 260px)' } : undefined}
      className="relative flex min-h-0 shrink-0 flex-col border-t border-(--ade-line)"
    >
      {isOpen && (
        <div
          role="separator"
          tabIndex={0}
          aria-label="커밋 기록 높이"
          aria-orientation="horizontal"
          aria-valuenow={height ?? undefined}
          aria-valuemin={MIN_HEIGHT}
          onDoubleClick={() => setHeight(null)}
          onPointerDown={(event) => {
            event.preventDefault();
            event.currentTarget.setPointerCapture(event.pointerId);
          }}
          onPointerMove={(event) => {
            const box = event.currentTarget.parentElement;
            if (event.currentTarget.hasPointerCapture(event.pointerId) && box) {
              resize(box.getBoundingClientRect().bottom - event.clientY);
            }
          }}
          onKeyDown={(event) => {
            const step = { ArrowUp: 28, ArrowDown: -28 }[event.key];
            const box = event.currentTarget.parentElement;
            if (step && box) {
              event.preventDefault();
              resize(box.offsetHeight + step);
            }
          }}
          className="absolute inset-x-0 -top-1 z-2 h-2 cursor-row-resize touch-none after:absolute after:inset-x-0 after:top-1/2 after:h-0.5 after:-translate-y-1/2 hover:after:bg-(--ade-blue) focus-visible:outline-none focus-visible:after:bg-(--ade-blue)"
        />
      )}
      <button
        type="button"
        aria-expanded={isOpen}
        onClick={() => setIsOpen(!isOpen)}
        className="flex h-9.5 shrink-0 items-center gap-1.5 px-4 text-(length:--ade-m)"
      >
        <Chevron size={14} aria-hidden className="text-(--ade-muted)" />
        커밋 기록
        <span className="text-(--ade-muted) tabular-nums">
          {state.commits.length}
        </span>
      </button>
      {isOpen && (
        <ul className="min-h-0 flex-1 overflow-y-auto px-2 pb-2">
          {rows.map((row) => (
            <CommitRow
              key={row.commit.id}
              row={row}
              width={width}
              state={state}
              tree={tree}
              isMine={mine.has(row.commit.id)}
            />
          ))}
        </ul>
      )}
    </section>
  );
}

const clock = new Intl.DateTimeFormat('ko-KR', { timeStyle: 'short' });

function CommitRow({
  row,
  width,
  state,
  tree,
  isMine,
}: {
  readonly row: GraphRow;
  readonly width: number;
  readonly state: GitState;
  readonly tree: WorkTree;
  /** 지금 보는 브랜치에서 닿는 커밋인지. 아니면 흐리게 보인다. */
  readonly isMine: boolean;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const { commit } = row;
  const branches = state.branches.filter((branch) => branch.tip === commit.id);
  const time = clock.format(new Date(commit.at));
  return (
    <li>
      <button
        type="button"
        aria-expanded={isOpen}
        onClick={() => setIsOpen(!isOpen)}
        title={`${commit.id.slice(0, 7)} ${commit.author}, ${time}\n${commit.message}`}
        className={joinClasses(
          'flex h-7 w-full items-center gap-1.75 rounded-[7px] pr-2 text-left text-(length:--ade-m) hover:bg-(--ade-hover)',
          !isMine && 'text-(--ade-muted)',
        )}
      >
        <Rail row={row} width={width} isHead={commit.id === tree.head} />
        {branches.map((branch) => (
          <BranchLabel
            key={branch.name}
            name={branch.name}
            lane={row.lane}
            isOn={branch.name === tree.branch}
          />
        ))}
        <span className="min-w-0 flex-1 truncate">{commit.message}</span>
        {commit.author === 'AI' && (
          <span className="shrink-0 text-(length:--ade-xs) text-(--ade-muted)">
            AI
          </span>
        )}
        <span className="shrink-0 text-(length:--ade-s) text-(--ade-muted)">
          {time}
        </span>
      </button>
      {isOpen && (
        <div className="flex">
          <svg
            aria-hidden
            width={width}
            className="shrink-0 self-stretch"
            preserveAspectRatio="none"
            viewBox={`0 0 ${width} 10`}
          >
            {row.below.map((lane) => (
              <Stroke key={lane} lane={lane} path={`M${x(lane)} 0V10`} />
            ))}
          </svg>
          <div className="min-w-0 flex-1 pb-1">
            <CommitFiles commit={commit.id} tree={tree.id} />
          </div>
        </div>
      )}
    </li>
  );
}

function CommitFiles({
  commit,
  tree,
}: {
  readonly commit: string;
  readonly tree: string;
}) {
  const { git } = useWork();
  const { show } = git;
  const [files, setFiles] = useState<readonly FileChange[] | 'failed' | null>(
    null,
  );
  useEffect(() => {
    let isGone = false;
    show(commit).then(
      (result) => !isGone && setFiles(result),
      () => !isGone && setFiles('failed'),
    );
    return () => {
      isGone = true;
    };
    // 커밋의 내용은 바뀌지 않으므로 상태가 달라져도 다시 묻지 않는다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [commit]);
  if (files === null || files === 'failed' || !files.length) {
    return (
      <p className="px-2 py-1 text-(length:--ade-s) text-(--ade-muted)">
        {files === null
          ? '읽고 있습니다'
          : files === 'failed'
            ? '읽지 못했습니다'
            : '바뀐 파일이 없습니다'}
      </p>
    );
  }
  return <ChangeTree files={files} tree={tree} from={commit} />;
}

function Stroke({
  lane,
  path,
}: {
  readonly lane: number;
  readonly path: string;
}) {
  return (
    <path
      d={path}
      fill="none"
      strokeWidth={2}
      vectorEffect="non-scaling-stroke"
      style={{ stroke: color(lane) }}
    />
  );
}

function Rail({
  row: { lane, above, hasParent, merged, commit },
  width,
  isHead,
}: {
  readonly row: GraphRow;
  readonly width: number;
  readonly isHead: boolean;
}) {
  const middle = ROW / 2;
  return (
    <svg
      aria-hidden
      width={width}
      height={ROW}
      viewBox={`0 0 ${width} ${ROW}`}
      className="shrink-0"
    >
      {above.map((line) => (
        <Stroke
          key={line.lane}
          lane={line.lane}
          path={
            line.path === 'through'
              ? `M${x(line.lane)} 0V${ROW}`
              : line.path === 'end'
                ? `M${x(lane)} 0V${middle}`
                : `M${x(line.lane)} 0C${x(line.lane)} 9 ${x(lane)} 5 ${x(lane)} ${middle}`
          }
        />
      ))}
      {hasParent && (
        <Stroke lane={lane} path={`M${x(lane)} ${middle}V${ROW}`} />
      )}
      {merged.map((other) => (
        <Stroke
          key={other}
          lane={other}
          path={`M${x(lane)} ${middle}C${x(lane)} 23 ${x(other)} 19 ${x(other)} ${ROW}`}
        />
      ))}
      <circle
        cx={x(lane)}
        cy={middle}
        r={isHead ? 5 : 4}
        strokeWidth={2}
        style={{
          stroke: color(lane),
          // 합친 커밋은 속을 비워 구별한다.
          fill: commit.parents.length > 1 ? 'var(--ade-side)' : color(lane),
        }}
      />
    </svg>
  );
}

function BranchLabel({
  name,
  lane,
  isOn,
}: {
  readonly name: string;
  readonly lane: number;
  readonly isOn: boolean;
}) {
  const style: CSSProperties & Record<'--lane', string> = {
    '--lane': color(lane),
  };
  return (
    <span
      style={style}
      className={joinClasses(
        'max-w-28 shrink-0 truncate rounded-[6px] border border-(--lane) px-1.5 text-(length:--ade-xs) leading-[1.6] text-(--ade-ink)',
        isOn
          ? 'bg-[color-mix(in_srgb,var(--lane)_34%,transparent)] font-semibold'
          : 'bg-[color-mix(in_srgb,var(--lane)_12%,transparent)]',
      )}
    >
      <span className="visually-hidden">브랜치 </span>
      {name}
    </span>
  );
}
