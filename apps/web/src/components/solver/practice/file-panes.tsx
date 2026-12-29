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
import { WriteReview } from '../../problems/version-reviews';
import type { FileData, FileList, PracticeLink } from './use-practice-link';
import { ProjectFiles } from '../project-files';
import type { ComponentProps } from 'react';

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
}
function List({ files, open }: ListProps) {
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
        </li>
      ))}
    </ul>
  );
}

type FilesProps = Omit<ComponentProps<typeof ProjectFiles>, 'fileTools'> & {
  readonly link: PracticeLink;
  readonly limit: number;
};
export function FilesWindow({ link, limit, ...props }: FilesProps) {
  const [removing, setRemoving] = useState<string | null>(null);
  const bytes = link.files.reduce((total, f) => total + f.size, 0);
  return (
    <ProjectFiles
      {...props}
      fileTools={(path) => (
        <>
          <div className="flex shrink-0 items-center gap-1 border-t border-line px-3 text-caption text-muted">
            <span className="mr-auto min-w-0 truncate tabular-nums">
              제출 {formatBytes(bytes)} / {formatBytes(limit)}
            </span>
            <IconButton
              label="파일 목록 새로고침"
              disabled={!link.connected}
              onClick={() => link.send({ type: 'file.list' })}
            >
              <RefreshCw size={15} />
            </IconButton>
            <IconButton
              label="선택한 파일 삭제"
              disabled={
                !link.connected ||
                !path ||
                !link.files.some((f) => f.path === path)
              }
              onClick={() => path && setRemoving(path)}
            >
              <Trash2 size={15} />
            </IconButton>
          </div>
          {removing && (
            <div className="text-reading flex flex-wrap items-center gap-3 bg-(--sand) px-4 py-3">
              <span className="mr-auto break-all">
                {removing}을 삭제할까요?
              </span>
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
          {link.warnings.length > 0 && (
            <p role="alert" className="text-cell bg-(--sand) p-3">
              {link.warnings.join(' ')}
            </p>
          )}
        </>
      )}
    />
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
      {attempt.problemVersionId && <WriteReview attempt={attempt} />}
      <div className="mt-6 flex gap-3">
        <ButtonLink href={'/problems/' + attempt.problemId}>
          문제로 돌아가기
        </ButtonLink>
        <ButtonLink href="/problems">문제 목록</ButtonLink>
      </div>
    </main>
  );
}
