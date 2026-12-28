'use client';

import { IconDownload } from '@tabler/icons-react';
import { useEffect, useState } from 'react';
import {
  readPracticeRecord,
  type PracticeRecord,
} from '../solver/practice-record';
import {
  downloadAttachment,
  type Attachment,
} from '../solver/submission-files';
import {
  getSubmissionFields,
  submissionError,
} from '../solver/submission-fields';
import { Button, ButtonLink } from '../ui/button';
import { Icon } from '../ui/icon';
import { BackLink, Note } from '../ui/layout';
import type { PracticeDetailProps } from './practice-detail';

export function PracticeResult({ id, practice }: PracticeDetailProps) {
  const [record, setRecord] = useState<PracticeRecord | null>(null);
  const [hasError, setHasError] = useState(false);
  const [savedOnServer, setSavedOnServer] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  useEffect(() => {
    void readPracticeRecord(id)
      .then(({ record, owner }) => {
        setRecord(record);
        setSavedOnServer(!!owner);
      })
      .catch(() => setUnavailable(true));
  }, [id]);
  const files = record?.studio.files.filter((file) => file.text.trim()) ?? [];
  const [failedFile, setFailedFile] = useState<string>();
  async function retrieve(file: Attachment) {
    try {
      await downloadAttachment(file);
      setFailedFile(undefined);
    } catch {
      setFailedFile(file.name);
    }
  }
  async function download() {
    try {
      const { zipSync, strToU8 } = await import('fflate');
      const entries = Object.fromEntries(
        files.map((file) => [file.name, strToU8(file.text)]),
      );
      const blob = new Blob([new Uint8Array(zipSync(entries))], {
        type: 'application/zip',
      });
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = id + '-submission.zip';
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
      setHasError(false);
    } catch {
      setHasError(true);
    }
  }
  return (
    <main className="container pt-8 pb-16">
      <div className="mx-auto max-w-result">
        <BackLink href="/problems">문제 목록</BackLink>
        <p className="label-field mt-8 text-blue-hover">
          {practice.client} · 제출 기록
        </p>
        <h1 className="title-page mt-2 mb-5">{practice.title}</h1>
        {record ? (
          <>
            <p className="mb-6">
              {new Date(record.submittedAt).toLocaleString('ko-KR')} 제출
              {practice.timeLimitMinutes && record.usedSeconds !== null && (
                <>
                  {' '}
                  · {Math.floor(record.usedSeconds / 60)}분{' '}
                  {record.usedSeconds % 60}초 사용
                </>
              )}
              {!!record.implementation?.languages.length &&
                ' · ' + record.implementation.languages.join(', ')}
            </p>
            <Note>
              {record.implementation ? (
                <>
                  {record.implementation.missing.length
                    ? '확인되지 않은 제출물 · ' +
                      record.implementation.missing.join(', ')
                    : '제출 파일 형식을 확인했습니다.'}{' '}
                  코드 실행과 기능 검증은 수행하지 않았습니다.
                </>
              ) : savedOnServer ? (
                '내 계정에 저장한 최근 제출입니다.'
              ) : (
                '이 브라우저에 저장한 최근 제출입니다.'
              )}
            </Note>
            {getSubmissionFields(practice).map((field) => {
              const value = record.studio.responses?.[field.label]?.trim();
              if (!value) return null;
              return (
                <section key={field.label} className="mt-8 break-words">
                  <h2 className="title-section mb-2">{field.label}</h2>
                  {field.kind === 'url' && !submissionError(field, value) ? (
                    <a
                      href={value}
                      target="_blank"
                      rel="noreferrer"
                      className="text-blue-hover underline"
                    >
                      {value}
                    </a>
                  ) : (
                    <p className="whitespace-pre-wrap">{value}</p>
                  )}
                </section>
              );
            })}
            {!!record.studio.attachments?.length && (
              <section className="mt-8">
                <h2 className="title-section mb-3">첨부 파일</h2>
                {record.studio.attachments.map((file) => (
                  <div
                    className="flex items-center justify-between gap-3 border-b border-line py-3"
                    key={file.key}
                  >
                    <span className="break-all">{file.name}</span>
                    <Button onClick={() => retrieve(file)}>다운로드</Button>
                  </div>
                ))}
                {failedFile && (
                  <p role="alert" className="text-red-hover">
                    {failedFile} 파일을 불러오지 못했습니다.
                  </p>
                )}
              </section>
            )}
            {files.length > 0 && (
              <>
                <div className="mt-8 mb-3 flex flex-wrap items-center justify-between gap-3">
                  <h2 className="title-section">제출 파일 {files.length}개</h2>
                  <Button onClick={download}>
                    <Icon icon={IconDownload} size={16} />
                    ZIP 다운로드
                  </Button>
                </div>
                {hasError && (
                  <p role="alert">
                    파일을 압축하지 못했습니다. 파일을 열어 내용을 복사할 수
                    있습니다.
                  </p>
                )}
                <div className="divide-y divide-line border-y border-line">
                  {files.map((file) => (
                    <details key={file.name} className="py-3">
                      <summary className="cursor-pointer font-mono text-ink">
                        {file.name}
                      </summary>
                      <pre className="text-cell mt-3 max-h-[400px] overflow-auto rounded-panel bg-soft p-4">
                        {file.text}
                      </pre>
                    </details>
                  ))}
                </div>
              </>
            )}
            {practice.questions.length > 0 && (
              <>
                <h2 className="title-section mt-9 mb-4">제출 후 질문</h2>
                {record.answers ? (
                  practice.questions.map((question, index) => (
                    <div key={question} className="mb-5">
                      <h3 className="label-field">
                        {index + 1}. {question}
                      </h3>
                      <p className="mt-1 whitespace-pre-wrap">
                        {record.answers?.[index]?.trim() ||
                          '답변하지 않았습니다.'}
                      </p>
                    </div>
                  ))
                ) : (
                  <ButtonLink href={`/problems/${id}/questions`}>
                    질문에 답하기
                  </ButtonLink>
                )}
              </>
            )}
          </>
        ) : (
          <p>
            {unavailable
              ? '제출 기록을 불러오지 못했습니다.'
              : '저장된 제출 기록이 없습니다.'}
          </p>
        )}
        <div className="mt-8">
          <ButtonLink href={`/problems/${id}`} variant="primary">
            문제로 돌아가기
          </ButtonLink>
        </div>
      </div>
    </main>
  );
}
