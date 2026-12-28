'use client';
import { useEffect, useRef, useState } from 'react';
import { FileText, RefreshCw, Trash2 } from 'lucide-react';
import {
  workspaceFile,
  workspaceFileList,
  type WorkspaceStatus,
} from '@project-c/contracts';
import { Button, ButtonLink, IconButton } from '../../ui/button';
import { api, describe, formatBytes } from './api';
import type { FileData, FileList, PracticeLink } from './use-practice-link';
import { PracticeTerminal } from './practice-terminal';

export function Preview({ file }: { readonly file: FileData | null }) {
  if (!file || !/\.html?$/i.test(file.path))
    return (
      <p className="text-reading p-5">
        파일에서 저장된 HTML 문서를 열고 미리보기를 선택하세요.
      </p>
    );
  const policy =
    "default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; form-action 'none'; base-uri 'none'; frame-src 'none'";
  const src =
    '<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="' +
    policy +
    '">' +
    file.text;
  return (
    <iframe
      title={file.path + ' 미리보기'}
      sandbox=""
      referrerPolicy="no-referrer"
      srcDoc={src}
      className="min-h-0 w-full flex-1 border-0 bg-white"
    />
  );
}

interface ListProps {
  readonly files: FileList;
  readonly open: (path: string) => void;
  readonly remove?: (path: string) => void;
}
function List({ files, open, remove }: ListProps) {
  return (
    <ul className="min-h-0 flex-1 overflow-auto">
      {!files.length && (
        <li className="text-cell p-5">저장된 파일이 없습니다.</li>
      )}
      {files.map((file) => (
        <li
          key={file.path}
          className="flex items-center gap-2 border-b border-line-row px-4 hover:bg-row-hover"
        >
          <button
            type="button"
            className="text-cell flex min-w-0 flex-1 items-center gap-2 py-3 text-left text-ink"
            onClick={() => open(file.path)}
          >
            <FileText size={16} className="shrink-0" />
            <span className="min-w-0 break-all">{file.path}</span>
            <span className="ml-auto shrink-0 tabular-nums">
              {formatBytes(file.size)}
            </span>
          </button>
          {remove && (
            <IconButton
              label={file.path + ' 삭제'}
              onClick={() => remove(file.path)}
            >
              <Trash2 size={15} />
            </IconButton>
          )}
        </li>
      ))}
    </ul>
  );
}

interface FilesProps {
  readonly link: PracticeLink;
  readonly limit: number;
  readonly open: (path?: string) => void;
}
export function FilesWindow({ link, limit, open }: FilesProps) {
  const [removing, setRemoving] = useState<string | null>(null);
  const bytes = link.files.reduce((total, f) => total + f.size, 0);
  return (
    <div className="flex min-h-0 flex-1 flex-col bg-(--paper)">
      <div className="flex items-center gap-3 border-b border-line p-4">
        <div className="mr-auto">
          <strong>작업 폴더</strong>
          <p className="text-caption mt-1 tabular-nums">
            제출 {formatBytes(bytes)} / {formatBytes(limit)} ·{' '}
            {link.files.length.toLocaleString()}개
          </p>
        </div>
        <IconButton
          label="파일 목록 새로고침"
          onClick={() => link.send({ type: 'file.list' })}
        >
          <RefreshCw size={16} />
        </IconButton>
        <Button size="small" onClick={() => open()}>
          새 파일
        </Button>
      </div>
      {removing && (
        <div className="text-reading flex flex-wrap items-center gap-3 bg-(--sand) px-4 py-3">
          <span className="mr-auto break-all">{removing}을 삭제할까요?</span>
          <Button size="small" onClick={() => setRemoving(null)}>
            취소
          </Button>
          <Button
            size="small"
            variant="danger"
            onClick={() => {
              link.send({
                type: 'file.delete',
                requestId: crypto.randomUUID(),
                data: { path: removing },
              });
              setRemoving(null);
            }}
          >
            삭제
          </Button>
        </div>
      )}
      <List files={link.files} open={open} remove={setRemoving} />
      {link.warnings.length > 0 && (
        <p role="alert" className="text-cell bg-(--sand) p-3">
          {link.warnings.join(' ')}
        </p>
      )}
    </div>
  );
}

interface EditorProps {
  readonly link: PracticeLink;
  readonly draft: FileData;
  readonly update: (file: FileData) => void;
  readonly preview: (path: string) => void;
  readonly save: () => void;
  readonly dirty: boolean;
}
export function Editor({
  link,
  draft,
  update,
  preview,
  save,
  dirty,
}: EditorProps) {
  const [terminal, setTerminal] = useState(true);
  return (
    <section className="flex min-h-0 flex-1 flex-col bg-(--paper)">
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2">
        <input
          type="text"
          aria-label="파일 경로"
          value={draft.path}
          onChange={(e) => update({ ...draft, path: e.target.value })}
          placeholder="파일 이름"
          className="text-cell min-h-control-sm min-w-24 flex-1 rounded-control border border-divider px-2 font-mono text-ink"
        />
        <span className="text-caption">
          {dirty ? '미저장' : draft.path ? '저장됨' : ''}
        </span>
        <Button
          size="small"
          disabled={!draft.path.trim() || !link.connected}
          onClick={save}
        >
          저장
        </Button>
        {/\.html?$/i.test(draft.path) && (
          <Button
            size="small"
            disabled={dirty}
            onClick={() => preview(draft.path)}
          >
            미리보기
          </Button>
        )}
        <Button
          size="small"
          variant="subtle"
          aria-pressed={terminal}
          onClick={() => setTerminal((v) => !v)}
        >
          터미널
        </Button>
      </div>
      <textarea
        className="min-h-0 flex-1 resize-none p-4 font-mono text-sm leading-6 text-ink outline-none focus-visible:ring-1 focus-visible:ring-inset"
        aria-label="파일 내용"
        spellCheck={false}
        autoCapitalize="off"
        value={draft.text}
        wrap="off"
        onChange={(e) => update({ ...draft, text: e.target.value })}
        onKeyDown={(e) => {
          if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
            e.preventDefault();
            save();
          }
        }}
      />
      <div className={terminal ? 'flex h-2/5 min-h-32 flex-col' : 'hidden'}>
        <PracticeTerminal kind="bash" link={link} live={terminal} />
      </div>
    </section>
  );
}

export function Submission({ attempt }: { readonly attempt: WorkspaceStatus }) {
  const [files, setFiles] = useState<FileList>([]);
  const [file, setFile] = useState<FileData | null>(null);
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(true);
  const latest = useRef('');
  const path = '/' + attempt.attemptId + '/submission';
  useEffect(() => {
    const controller = new AbortController();
    void api(path, workspaceFileList, undefined, undefined, controller.signal)
      .then((result) => setFiles(result.files))
      .catch((err) => {
        if (!controller.signal.aborted) setNotice(describe(err));
      })
      .finally(() => setLoading(false));
    return () => controller.abort();
  }, [path]);
  async function open(name: string) {
    latest.current = name;
    setNotice('');
    try {
      const data = await api(
        path + '?path=' + encodeURIComponent(name),
        workspaceFile,
      );
      if (latest.current === name) setFile(data);
    } catch (error) {
      if (latest.current === name) setNotice(describe(error));
    }
  }
  return (
    <main className="container py-12">
      <h1 className="sphinx-title">제출이 완료됐어요</h1>
      <p className="text-reading mt-3">
        {attempt.fallbackAt
          ? new Date(attempt.fallbackAt).toLocaleString('ko-KR') +
            '에 저장한 사본으로 제출했습니다.'
          : '제출한 파일은 여기서 다시 확인할 수 있어요.'}
      </p>
      {attempt.logsIncomplete && (
        <p className="text-cell mt-2">
          일부 행동 기록이 누락됐습니다. 제출은 정상적으로 처리됐습니다.
        </p>
      )}
      <div className="mt-7 grid min-h-96 overflow-hidden rounded-panel border border-divider md:h-[58dvh] md:grid-cols-[minmax(280px,30%)_1fr]">
        <div className="flex min-h-0 flex-col overflow-hidden border-r border-divider">
          {loading ? (
            <p role="status" className="p-4">
              파일 목록을 불러오고 있습니다.
            </p>
          ) : (
            <List files={files} open={(name) => void open(name)} />
          )}
        </div>
        <div className="flex min-h-80 flex-col overflow-auto bg-(--paper)">
          {notice ? (
            <p role="alert" className="text-reading p-6">
              {notice}
            </p>
          ) : !file ? (
            <p className="text-reading p-6">열어 볼 파일을 선택하세요.</p>
          ) : /\.html?$/i.test(file.path) ? (
            <Preview file={file} />
          ) : (
            <pre className="p-5 font-mono text-sm whitespace-pre-wrap text-ink">
              {file.text}
            </pre>
          )}
        </div>
      </div>
      <div className="mt-6 flex gap-3">
        <ButtonLink href={'/problems/' + attempt.problemId}>
          문제로 돌아가기
        </ButtonLink>
        <ButtonLink href="/problems">문제 목록</ButtonLink>
      </div>
    </main>
  );
}
