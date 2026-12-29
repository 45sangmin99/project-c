import { useEffect, useRef, useState } from 'react';
import { FileText, FilePenLine } from 'lucide-react';
import { fileNameForCreation, getPathError, type WorkFile } from './solver';

export interface FileActions {
  readonly files: WorkFile[];
  readonly onCreate: (name: string) => void;
  readonly onOpen: (name: string) => void;
  readonly validatePath?: (path: string, files: WorkFile[]) => string;
}
export function NewFileRow({
  files,
  onCreate,
  onCancel,
  variant,
  directory = '',
  validatePath,
}: {
  readonly files: WorkFile[];
  readonly onCreate: (name: string) => void;
  readonly onCancel: () => void;
  readonly directory?: string;
  readonly validatePath?: FileActions['validatePath'];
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
    const value = inputRef.current?.value ?? '';
    const leaf = validatePath ? value.trim() : fileNameForCreation(value);
    const name = directory ? directory + '/' + leaf : leaf;
    const issue = (validatePath ?? getPathError)(name, files);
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
          ? 'pl-5.5 pr-1 text-micro'
          : variant === 'project'
            ? 'px-3 py-1 border-b border-line text-cell'
            : 'px-2 text-caption'
      }
    >
      <label
        className={
          variant === 'vsc'
            ? 'flex h-6 items-center gap-1'
            : 'flex min-h-control-sm items-center gap-2'
        }
      >
        <Icon size={16} className="shrink-0 opacity-75" />
        <input
          ref={inputRef}
          aria-label="새 파일 이름"
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          className="min-w-0 flex-1 border-0 bg-transparent p-0 text-inherit outline-none focus:outline-none"
          maxLength={validatePath ? 1024 : 200}
          placeholder="파일 이름 또는 경로"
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
        <div className="pb-1 text-micro text-red" role="alert">
          {error}
        </div>
      )}
    </div>
  );
}
