'use client';
import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ChevronDown,
  FileText,
  FolderClosed,
  List as ListIcon,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import {
  practiceMaterial,
  workspaceFile,
  workspaceFileList,
  type WorkspaceStatus,
} from '@project-c/contracts';
import { Button, ButtonLink, IconButton } from '../../ui/button';
import { api, attemptPath, describe, formatBytes } from './api';
import { TrialRecord } from './trial-record';
import { WriteReview } from '../../problems/version-reviews';
import { SubmissionAnalysis } from './submission-analysis';
import { AssessmentGradeGate } from '../assessment/assessment-result';
import styles from './submission.module.css';
import type { FileData, FileList, PracticeLink } from './use-practice-link';
import { ProjectFiles } from '../project-files';
import type { ComponentProps, ReactNode } from 'react';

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
  return (
    <ProjectFiles
      {...props}
      fileTools={(path) => <FileTools link={link} limit={limit} path={path} />}
    />
  );
}

export function FileTools({
  link,
  limit,
  path,
}: Pick<FilesProps, 'link' | 'limit'> & { readonly path?: string }) {
  const [removing, setRemoving] = useState<string | null>(null);
  const bytes = link.files.reduce((total, f) => total + f.size, 0);
  return (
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
            !link.connected || !path || !link.files.some((f) => f.path === path)
          }
          onClick={() => path && setRemoving(path)}
        >
          <Trash2 size={15} />
        </IconButton>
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
      {link.warnings.length > 0 && (
        <p role="alert" className="text-cell bg-(--sand) p-3">
          {link.warnings.join(' ')}
        </p>
      )}
    </>
  );
}

export function Submission({
  attempt,
  onAnalysisAccepted,
  title,
  browserRecordHref,
  children,
}: {
  readonly attempt: WorkspaceStatus;
  readonly onAnalysisAccepted?: () => void;
  readonly title: string;
  readonly browserRecordHref?: string;
  readonly children?: ReactNode;
}) {
  function showResult(legacy: ReactNode) {
    return (
      children ?? (
        <AssessmentGradeGate
          attempt={attempt}
          files={<SubmittedFiles attempt={attempt} />}
        >
          {legacy}
        </AssessmentGradeGate>
      )
    );
  }
  return (
    <ResultLayout
      heading={
        attempt.trial?.reviewed
          ? '분석 결과'
          : attempt.pinnedProblem &&
              practiceMaterial(attempt.problemId, attempt.pinnedProblem.number)
            ? '작업 기록을 저장했어요'
            : undefined
      }
      title={attempt.pinnedProblem?.title ?? title}
      problemId={attempt.problemId}
      browserRecordHref={browserRecordHref}
      warnings={
        <>
          {attempt.trial && (
            <div className={styles.warning}>
              <TrialRecord attempt={attempt} />
            </div>
          )}
          {attempt.fallbackAt && (
            <p className={styles.warning}>
              {new Date(attempt.fallbackAt).toLocaleString('ko-KR')}에 저장한
              사본으로 제출했습니다.
            </p>
          )}
          {attempt.logsIncomplete && (
            <p className={styles.warning}>
              제출 파일을 저장했어요. 일부 작업 기록은 저장 여부를 확인하지
              못했어요.
            </p>
          )}
        </>
      }
    >
      {showResult(
        <SubmissionAnalysis
          trial={attempt.trial}
          onAnalysisAccepted={onAnalysisAccepted}
          followUp={!attempt.trial && attempt.followUpPending}
          evidenceEnabled={!!attempt.trial || attempt.evidenceEnabled}
          problemId={attempt.problemId}
          key={attempt.attemptId}
          attemptId={attempt.attemptId}
        >
          <SubmittedFiles attempt={attempt} />
        </SubmissionAnalysis>,
      )}
      {!attempt.trial && attempt.problemVersionId && (
        <WriteReview attempt={attempt} />
      )}
    </ResultLayout>
  );
}

export function ResultLayout({
  title,
  problemId,
  browserRecordHref,
  heading = '제출이 완료됐어요',
  warnings,
  children,
}: {
  title: string;
  problemId: string;
  browserRecordHref?: string;
  heading?: string;
  warnings?: ReactNode;
  children: ReactNode;
}) {
  return (
    <main className={styles.page} data-practice-result="">
      <div className={styles.dashboard}>
        <header className={styles.header}>
          <div className={styles.intro}>
            <h1>{heading}</h1>
            <p>{title}</p>
          </div>
          <nav aria-label="문제 이동" className="flex-wrap">
            {browserRecordHref && (
              <ButtonLink href={browserRecordHref} prefetch={false}>
                이전 브라우저 기록
              </ButtonLink>
            )}
            <ButtonLink href={'/problems/' + problemId}>
              <ArrowLeft size={16} aria-hidden />
              문제로 돌아가기
            </ButtonLink>
            <ButtonLink href="/problems" variant="primary">
              <ListIcon size={16} aria-hidden />
              문제 목록
            </ButtonLink>
          </nav>
        </header>
        {warnings}
        <div className={styles.wrap}>{children}</div>
      </div>
    </main>
  );
}

function SubmittedFiles({ attempt }: { readonly attempt: WorkspaceStatus }) {
  const [files, setFiles] = useState<FileList>([]);
  const [file, setFile] = useState<FileData | null>(null);
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(true);
  const latest = useRef('');
  const path = attemptPath(attempt.attemptId, !!attempt.trial) + '/submission';
  useEffect(() => {
    const controller = new AbortController();
    void api(path, workspaceFileList, undefined, undefined, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) setFiles(result.files);
      })
      .catch((err) => {
        if (!controller.signal.aborted) setNotice(describe(err));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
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
    <SubmittedFilesView
      files={files}
      file={file}
      notice={notice}
      loading={loading}
      open={open}
    />
  );
}

export function SubmittedFilesView({
  files,
  file,
  notice,
  loading,
  open,
}: {
  readonly files: FileList;
  readonly file: FileData | null;
  readonly notice: string;
  readonly loading: boolean;
  readonly open: (name: string) => void;
}) {
  return (
    <details className={styles.files}>
      <summary>
        <FolderClosed size={19} aria-hidden />
        제출한 파일
        {!loading && !notice && <span>{files.length}개</span>}
        {!files.length && notice && <span>목록 확인 필요</span>}
        <ChevronDown size={18} aria-hidden />
      </summary>
      <div className="grid h-[clamp(300px,44dvh,420px)] grid-cols-1 grid-rows-[auto_minmax(0,1fr)] overflow-hidden border-t border-divider md:grid-cols-[minmax(280px,30%)_minmax(0,1fr)] md:grid-rows-1">
        <div className="flex min-h-0 flex-col overflow-hidden border-divider max-md:max-h-[140px] max-md:border-b md:border-r">
          {loading ? (
            <p role="status" className="p-4">
              파일 목록을 불러오고 있습니다.
            </p>
          ) : (
            <List files={files} open={(name) => void open(name)} />
          )}
        </div>
        <div className="flex min-h-0 min-w-0 flex-col overflow-auto bg-(--paper)">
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
    </details>
  );
}
