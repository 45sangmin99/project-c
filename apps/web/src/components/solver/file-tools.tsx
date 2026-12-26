import { useEffect, useRef, useState } from 'react';
import { FileText, FilePenLine } from 'lucide-react';
import { fileNameForCreation, getPathError, type WorkFile } from './solver';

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
  directory = '',
}: {
  readonly files: WorkFile[];
  readonly onCreate: (name: string) => void;
  readonly onCancel: () => void;
  readonly directory?: string;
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
    const leaf = fileNameForCreation(inputRef.current?.value ?? '');
    const name = directory ? directory + '/' + leaf : leaf;
    const issue = getPathError(name, files);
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
          maxLength={200}
          placeholder="파일 이름 또는 src/main.py"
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
