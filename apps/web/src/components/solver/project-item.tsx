import { LockKeyhole } from 'lucide-react';
import { PaperIcon } from './mac-desktop/paper-icon';
import { AppIcon } from './desktop-art';
import type { ProjectEntry } from './project-tree';

function DocumentIcon({ name }: { readonly name: string }) {
  const extension = name.split('.').at(-1)?.toUpperCase() ?? '';
  return (
    <svg
      aria-hidden="true"
      width="47"
      height="56"
      viewBox="0 0 54 64"
      className="drop-shadow-[0_1px_1px_#0002]"
    >
      <path
        d="M8 1h26l16 16v41q0 5-5 5H8q-5 0-5-5V6Q3 1 8 1Z"
        fill="white"
        stroke="#c9cbd0"
      />
      <path d="M34 1v12q0 5 5 5h11" stroke="#c9cbd0" fill="#e8eaee" />
      <path d="M11 13h16" stroke="#919399" strokeWidth="3" />
      <path
        d="M11 23h31m-31 5h29m-29 5h31m-31 5h20"
        stroke="#c4c8cf"
        strokeWidth="2"
      />
      <text
        x="26"
        y="55"
        fill="#95979e"
        fontSize="11"
        fontWeight="500"
        textAnchor="middle"
      >
        {extension.length <= 5 ? extension : 'FILE'}
      </text>
    </svg>
  );
}

export function entrySize(entry: ProjectEntry): string {
  if (entry.kind === 'folder') {
    return entry.size + '개 항목';
  }
  return entry.size < 1000
    ? entry.size + '바이트'
    : (entry.size / 1000).toLocaleString('ko-KR', {
        maximumFractionDigits: 1,
      }) + 'KB';
}

export function ProjectItem({
  entry,
  isList,
  isSelected,
  onSelect,
  onOpen,
}: {
  readonly entry: ProjectEntry;
  readonly isList: boolean;
  readonly isSelected: boolean;
  readonly onSelect: () => void;
  readonly onOpen: () => void;
}) {
  const isFolder = entry.kind === 'folder';
  const access = entry.readOnly ? '읽기 전용' : '작업 파일';
  return (
    <button
      className={
        'group flex min-w-0 items-center rounded-panel ' +
        (isList
          ? 'finder-row text-cell w-full min-h-control gap-2 px-2 text-left font-medium hover:bg-blue-bg aria-pressed:bg-blue-selected aria-pressed:text-blue-hover'
          : 'flex-col self-start gap-1')
      }
      aria-label={entry.name}
      aria-pressed={isSelected}
      title={entry.path + ' · ' + (isFolder ? entrySize(entry) : access)}
      onClick={(event) => {
        if (
          event.detail === 0 ||
          ('pointerType' in event.nativeEvent &&
            event.nativeEvent.pointerType === 'touch')
        ) {
          onOpen();
        } else {
          onSelect();
        }
      }}
      onDoubleClick={onOpen}
    >
      {isList ? (
        <>
          {isFolder ? <AppIcon app="files" size={20} /> : <PaperIcon />}
          <span className="min-w-0 flex-1 truncate">{entry.name}</span>
          <span className="text-caption w-22 shrink-0 text-right text-muted tabular-nums group-aria-pressed:text-blue-hover">
            {entrySize(entry)}
          </span>
          <span className="finder-kind text-caption ml-4 w-20 shrink-0 text-muted group-aria-pressed:text-blue-hover">
            {isFolder ? '폴더' : access}
          </span>
        </>
      ) : (
        <>
          <span className="relative grid size-16 place-items-center rounded-panel group-hover:bg-blue-bg group-aria-pressed:bg-blue-selected">
            {isFolder ? (
              <span className="yl-art w-14">
                <AppIcon app="files" size={24} />
              </span>
            ) : (
              <DocumentIcon name={entry.name} />
            )}
            {!isFolder && entry.readOnly && (
              <span
                className="absolute right-1 bottom-1 grid size-icon-md place-items-center rounded-round bg-muted text-on-fill ring-2 ring-surface"
                title={access}
              >
                <LockKeyhole size={16} className="size-3" strokeWidth={2.5} />
              </span>
            )}
          </span>
          <span className="text-caption line-clamp-2 max-w-full rounded-control px-1.5 py-0.5 group-aria-pressed:bg-blue-hover group-aria-pressed:text-on-fill">
            {entry.name}
          </span>
        </>
      )}
    </button>
  );
}
