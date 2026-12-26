import { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, FileText, FilePlus2, FilePenLine } from 'lucide-react';
import {
  ANSWER,
  fileNameForCreation,
  getFileError,
  type WorkFile,
} from './solver';

export interface FileActions {
  readonly files: WorkFile[];
  readonly onCreate: (name: string) => void;
  readonly onOpen: (name: string) => void;
}
export function NewFileRow({
  files,
  onCreate,
  onCancel,
  variant,
}: {
  readonly files: WorkFile[];
  readonly onCreate: (name: string) => void;
  readonly onCancel: () => void;
  readonly variant: 'project' | 'vsc' | 'orca';
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    const field = inputRef.current;
    field?.scrollIntoView({ block: 'nearest' });
    field?.focus({ preventScroll: true });
  }, []);
  const Icon = variant === 'orca' ? FilePenLine : FileText;
  function create() {
    const name = fileNameForCreation(inputRef.current?.value ?? '');
    const issue = getFileError(name, files);
    if (issue) {
      setError(issue);
      return;
    }
    onCancel();
    onCreate(name);
  }
  return (
    <div
      className={
        variant === 'vsc'
          ? 'pl-[22px] pr-1 text-[12px]'
          : variant === 'project'
            ? 'px-2.5 py-2 border-b border-(--edge) text-[13px]'
            : 'px-[7px] text-[12px]'
      }
    >
      <label
        className={
          variant === 'vsc'
            ? 'flex h-6 items-center gap-[5px]'
            : 'flex min-h-[29px] items-center gap-[7px]'
        }
      >
        <Icon
          size={variant === 'project' ? 16 : 14}
          className="shrink-0 opacity-75"
        />
        <input
          ref={inputRef}
          aria-label="새 파일 이름"
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          className="min-w-0 flex-1 border-0 bg-transparent p-0 text-inherit outline-none focus:outline-none"
          maxLength={60}
          placeholder="파일 이름"
          enterKeyHint="done"
          onChange={() => setError('')}
          onBlur={(e) => {
            if (!e.currentTarget.value.trim()) onCancel();
          }}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing || event.keyCode === 229) return;
            if (event.key === 'Enter' || event.key === 'Escape') {
              event.preventDefault();
              event.stopPropagation();
              if (event.key === 'Escape') {
                onCancel();
              } else {
                create();
              }
            }
          }}
        />
      </label>
      {error && (
        <div className="pb-1 text-[11px] text-red" role="alert">
          {error}
        </div>
      )}
    </div>
  );
}
export function ProjectFiles({
  files,
  onCreate,
  onOpen,
  onEditor,
  editable,
}: FileActions & {
  readonly onEditor: () => void;
  readonly editable: WorkFile[];
}) {
  const [adding, setAdding] = useState(false);
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-auto px-4 py-3">
      {files.map((file) => (
        <button
          key={file.name}
          className="flex shrink-0 items-center gap-2.5 border-b border-(--edge) px-2.5 py-2 text-left hover:bg-(--hover)"
          onClick={() => onOpen(file.name)}
        >
          <FileText size={16} className="text-(--accent)" />
          <span className="truncate">{file.name}</span>
          <span className="ml-auto shrink-0 text-[11px] text-(--sub)">
            {file.name === ANSWER
              ? '제출 파일'
              : editable.includes(file)
                ? '작업 파일'
                : '읽기 전용'}
          </span>
          <ArrowUpRight size={13} />
        </button>
      ))}
      {adding && (
        <NewFileRow
          files={files}
          variant="project"
          onCreate={onCreate}
          onCancel={() => setAdding(false)}
        />
      )}
      <div className="mt-auto flex shrink-0 justify-end gap-2 pt-4 text-[12px] font-medium">
        <button
          className="flex items-center gap-1.5 rounded-panel bg-(--hover) px-3 py-2"
          onClick={() => setAdding(true)}
        >
          <FilePlus2 size={15} />새 파일
        </button>
        <button
          className="rounded-panel bg-(--accent) px-3 py-2 text-(--paper)"
          onClick={onEditor}
        >
          VS Code로 열기
        </button>
      </div>
    </div>
  );
}
