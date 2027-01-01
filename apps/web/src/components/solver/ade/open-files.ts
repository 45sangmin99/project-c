/** 연 파일의 내용. 칸마다 다른 파일을 함께 고칠 수 있어 파일마다 따로 둔다. */
export interface OpenFile {
  /** 워크트리와 경로를 함께 담은 열쇠(file-key.ts) */
  readonly path: string;
  readonly text: string;
  /** 서버에 있는 것으로 아는 내용. 새 파일은 아직 없다. */
  readonly saved: string | null;
  readonly status: 'loading' | 'ready' | 'failed';
  readonly error?: string;
  /** 읽기를 기다리는 요청. 그 뒤에 온 답은 버린다. */
  readonly reading?: string;
  readonly writing?: { readonly id: string; readonly text: string };
  /** 고치는 동안 AI나 터미널이 바꾼 내용 */
  readonly outside?: string;
}
export type OpenFiles = Readonly<Record<string, OpenFile>>;
export type FileAction =
  | { readonly type: 'read'; readonly path: string; readonly id: string }
  | { readonly type: 'loaded'; readonly id: string; readonly text: string }
  | { readonly type: 'create'; readonly path: string }
  | { readonly type: 'edit'; readonly path: string; readonly text: string }
  | { readonly type: 'write'; readonly path: string; readonly id: string }
  | { readonly type: 'saved'; readonly id: string }
  | { readonly type: 'failed'; readonly id?: string; readonly error: string }
  | { readonly type: 'take-outside'; readonly path: string }
  | { readonly type: 'keep-mine'; readonly path: string }
  | { readonly type: 'forget'; readonly path: string }
  | { readonly type: 'reconnect' };

export function isDirty(file: OpenFile | undefined): boolean {
  return !!file && file.status === 'ready' && file.text !== file.saved;
}

function patch(files: OpenFiles, path: string, change: Partial<OpenFile>) {
  const file = files[path];
  return file ? { ...files, [path]: { ...file, ...change } } : files;
}

function waitingFor(files: OpenFiles, id?: string): OpenFile | undefined {
  const waiting = Object.values(files).filter(
    (file) => file.reading || file.writing,
  );
  // 예전 실행 이미지는 실패한 요청의 번호를 알려 주지 않는다. 기다리는 것이 하나면 그것으로 본다.
  return id
    ? waiting.find((file) => file.reading === id || file.writing?.id === id)
    : waiting.length === 1
      ? waiting[0]
      : undefined;
}

export function reduceFiles(files: OpenFiles, action: FileAction): OpenFiles {
  switch (action.type) {
    case 'read': {
      const { path, id } = action;
      return files[path] && files[path].status !== 'failed'
        ? patch(files, path, { reading: id })
        : {
            ...files,
            [path]: {
              path,
              text: '',
              saved: null,
              status: 'loading',
              reading: id,
            },
          };
    }
    case 'loaded': {
      const { id, text } = action;
      const file = Object.values(files).find((item) => item.reading === id);
      if (!file) {
        return files;
      }
      const { path } = file;
      const change = { reading: undefined, status: 'ready' as const };
      if (!isDirty(file)) {
        return patch(files, path, {
          ...change,
          text,
          saved: text,
          outside: undefined,
        });
      }
      // 고치는 중이면 덮어쓰지 않고 바뀌었다고 알린다. 저장하면 그 내용을 덮는다.
      return patch(files, path, {
        ...change,
        outside: text === file.saved || text === file.text ? undefined : text,
        saved: text === file.text ? text : file.saved,
      });
    }
    case 'create':
      return {
        ...files,
        [action.path]: {
          path: action.path,
          text: '',
          saved: null,
          status: 'ready',
        },
      };
    case 'edit':
      return patch(files, action.path, { text: action.text });
    case 'write': {
      const file = files[action.path];
      return file
        ? patch(files, action.path, {
            writing: { id: action.id, text: file.text },
            error: undefined,
          })
        : files;
    }
    case 'saved': {
      const file = Object.values(files).find(
        (item) => item.writing?.id === action.id,
      );
      return file?.writing
        ? patch(files, file.path, {
            saved: file.writing.text,
            writing: undefined,
            outside: undefined,
          })
        : files;
    }
    case 'failed': {
      const file = waitingFor(files, action.id);
      if (!file) {
        return files;
      }
      return patch(files, file.path, {
        reading: undefined,
        writing: undefined,
        error: action.error,
        status: file.status === 'loading' ? 'failed' : file.status,
      });
    }
    case 'take-outside': {
      const text = files[action.path]?.outside;
      return text === undefined
        ? files
        : patch(files, action.path, { text, saved: text, outside: undefined });
    }
    case 'keep-mine': {
      const text = files[action.path]?.outside;
      return text === undefined
        ? files
        : patch(files, action.path, { saved: text, outside: undefined });
    }
    case 'forget':
      return Object.fromEntries(
        Object.entries(files).filter(([path]) => path !== action.path),
      );
    case 'reconnect':
      // 끊긴 동안의 답은 오지 않는다. 저장은 저절로 다시 보내지 않는다.
      return Object.fromEntries(
        Object.entries(files).map(([path, file]) => [
          path,
          { ...file, reading: undefined, writing: undefined },
        ]),
      );
    default:
      throw new Error(`처리하지 않은 동작: ${action satisfies never}`);
  }
}
