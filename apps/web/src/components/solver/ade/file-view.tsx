import { IconDeviceFloppy, IconEye } from '@tabler/icons-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useEditorEvidence } from '../practice/editor-evidence';
import { Preview } from '../practice/file-panes';
import { useWork } from './ade-context';
import { TextButton } from './buttons';
import { CodeText } from './code-text';
import { FileIcon } from './file-icon';
import { languageOf } from './highlight';
import { parseFileKey } from './file-key';
import { MAIN, treeName } from './git-state';
import { isDirty } from './open-files';

/** path는 워크트리까지 담은 열쇠다. */
export function FileView({ path: key }: { readonly path: string }) {
  const { tree, path } = parseFileKey(key);
  const { files, fileActions, isBlocked } = useWork();
  const file = files[key];
  const isUnsaved = isDirty(file);
  const canPreview = /\.html?$/i.test(path) && file?.status === 'ready';
  const [isShown, setIsShown] = useState(false);
  return (
    <>
      <div className="flex h-8.5 shrink-0 items-center gap-1.75 border-b border-(--ade-line) pr-2 pl-4 text-(length:--ade-m) text-(--ade-muted)">
        <FileIcon path={path} />
        <span className="min-w-0 truncate">{path.split('/').join(' / ')}</span>
        {tree !== MAIN && <span className="shrink-0">{treeName(tree)}</span>}
        <span className="flex-1" />
        {canPreview && (
          <TextButton
            aria-pressed={isShown}
            data-tip="문서로 보기"
            data-tip-text="스크립트와 바깥 파일은 넣지 않고 보입니다."
            onClick={() => setIsShown(!isShown)}
            className="aria-pressed:bg-(--ade-hover) aria-pressed:text-(--ade-ink)"
          >
            <IconEye size={15} aria-hidden />
            문서로 보기
          </TextButton>
        )}
        {file?.writing ? (
          <span role="status">저장 중</span>
        ) : (
          isUnsaved && (
            <TextButton
              disabled={isBlocked}
              data-tip="저장"
              data-tip-keys="⌘S"
              onClick={() => fileActions.save(key)}
              className="text-(--ade-ink)"
            >
              <IconDeviceFloppy size={15} aria-hidden />
              저장
            </TextButton>
          )
        )}
      </div>
      {file?.outside !== undefined && (
        <Bar text="고치는 동안 이 파일이 다른 곳에서 바뀌었습니다.">
          <TextButton look="line" onClick={() => fileActions.takeOutside(key)}>
            바뀐 내용 열기
          </TextButton>
          <TextButton onClick={() => fileActions.keepMine(key)}>
            내 내용 유지
          </TextButton>
        </Bar>
      )}
      {file?.error && file.status === 'ready' && (
        <Bar text={'저장하지 못했습니다. ' + file.error} />
      )}
      {!file || file.status === 'loading' ? (
        <p role="status" className="m-auto text-(--ade-muted)">
          파일을 열고 있습니다
        </p>
      ) : file.status === 'failed' ? (
        <div className="m-auto grid justify-items-center gap-3 p-6 text-center">
          <p role="alert">{file.error}</p>
          <TextButton look="line" onClick={() => fileActions.read(key)}>
            다시 열기
          </TextButton>
        </div>
      ) : canPreview && isShown ? (
        <Preview file={{ path, text: file.text }} />
      ) : (
        <Editor fileId={key} path={path} text={file.text} />
      )}
    </>
  );
}

function Bar({
  text,
  children,
}: {
  readonly text: string;
  readonly children?: React.ReactNode;
}) {
  return (
    <div
      role="alert"
      className="flex shrink-0 flex-wrap items-center gap-2 border-b border-(--ade-warn-line) bg-(--ade-raise) px-4 py-1.5 text-(length:--ade-m)"
    >
      <span className="min-w-0 flex-1">{text}</span>
      {children}
    </div>
  );
}

function Editor({
  fileId,
  path,
  text,
}: {
  readonly fileId: string;
  readonly path: string;
  readonly text: string;
}) {
  const { fileActions, attempt, send, isBlocked } = useWork();
  const evidence = useEditorEvidence(
    attempt.evidenceEnabled
      ? (data) => {
          send({ type: 'web.action', data });
        }
      : undefined,
  );
  const finish = useRef(evidence.finish);
  useEffect(() => {
    finish.current = evidence.finish;
  });
  useEffect(() => () => finish.current(), []);
  const painted = useMemo(
    () => <CodeText text={text} language={languageOf(path)} />,
    [text, path],
  );
  const lines = useMemo(() => {
    const count = text.split('\n').length - (text.endsWith('\n') ? 1 : 0);
    return Array.from({ length: Math.max(1, count) }, (_, n) => n + 1).join(
      '\n',
    );
  }, [text]);
  const inputStyle =
    'm-0 border-0 pr-6 pl-1 font-mono text-(length:--ade-mono) leading-(--ade-mono-line) tracking-normal [overflow-wrap:normal] [word-break:normal] whitespace-pre [tab-size:2]';
  return (
    <div className="min-h-0 flex-1 overflow-auto">
      <div className="grid min-h-full min-w-max grid-cols-[auto_1fr] pt-2.5 pb-10">
        <div
          aria-hidden
          className="sticky left-0 z-1 bg-(--ade-bg) pr-3.5 pl-4.5 text-right font-mono text-(length:--ade-mono) leading-(--ade-mono-line) tracking-normal whitespace-pre text-(--ade-muted) opacity-75 select-none"
        >
          {lines}
        </div>
        <div className="relative">
          <pre aria-hidden className={inputStyle}>
            {painted}
            {'\n'}
          </pre>
          <textarea
            {...evidence.bind({ path }, text)}
            aria-label={path + ' 편집'}
            spellCheck={false}
            autoCapitalize="off"
            readOnly={isBlocked}
            value={text}
            onChange={(event) => fileActions.edit(fileId, event.target.value)}
            onKeyDown={(event) => {
              // 탭 키로 칸을 벗어나려면 Esc를 먼저 누른다.
              if (event.key === 'Escape') {
                event.currentTarget.blur();
              } else if (
                event.key === 'Tab' &&
                !event.shiftKey &&
                !event.nativeEvent.isComposing
              ) {
                event.preventDefault();
                // 되돌리기 기록에 남도록 직접 입력한 것처럼 넣는다.
                document.execCommand('insertText', false, '  ');
              }
            }}
            className={
              inputStyle +
              ' absolute inset-0 size-full resize-none overflow-hidden bg-transparent text-transparent caret-(--ade-ink) selection:bg-[color-mix(in_srgb,var(--ade-blue)_28%,transparent)] selection:text-transparent focus-visible:outline-none'
            }
          />
        </div>
      </div>
    </div>
  );
}
