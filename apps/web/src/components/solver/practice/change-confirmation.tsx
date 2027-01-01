'use client';
import { useEffect, useState } from 'react';
import { publicProblem, type PublicProblem } from '@project-c/contracts';
import { ButtonLink } from '../../ui/button';
import { workspaceHref } from './practice-surface';

async function version(path: string, signal: AbortSignal) {
  const result = await fetch(path, { signal, cache: 'no-store' });
  if (!result.ok) return null;
  return publicProblem.parse(await result.json());
}

export function ChangeConfirmation({
  problemId,
  previous,
}: {
  readonly problemId: string;
  readonly previous?: string;
}) {
  const [current, setCurrent] = useState<PublicProblem | null>(null);
  const [before, setBefore] = useState<PublicProblem | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    const path = '/api/practice-problems/' + problemId;
    void Promise.all([
      version(path, controller.signal),
      previous
        ? version(
            path + '/versions/' + encodeURIComponent(previous),
            controller.signal,
          )
        : null,
    ])
      .then(([next, prior]) => {
        if (controller.signal.aborted) return;
        setCurrent(next);
        setBefore(prior);
        setFailed(!next);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [problemId, previous]);
  const changes =
    before && current
      ? [
          before.title !== current.title && '제목',
          before.client !== current.client && '담당자',
          before.request !== current.request && '요청문',
          (before.statement !== current.statement ||
            JSON.stringify(before.sections) !==
              JSON.stringify(current.sections)) &&
            '지문',
          JSON.stringify(before.attachments) !==
            JSON.stringify(current.attachments) && '제공 파일',
          before.timeLimitMinutes !== current.timeLimitMinutes && '제한 시간',
        ].filter(Boolean)
      : [];
  return (
    <>
      {current ? (
        <section className="grid gap-3" aria-live="polite">
          <h2 className="title-section">{current.title}</h2>
          <p>
            {before && (
              <>
                {before.number}판 · {before.timeLimitMinutes}분에서{' '}
              </>
            )}
            {current.number}판 · {current.timeLimitMinutes}분
            {before ? '으로 바뀌었어요.' : '입니다.'}
          </p>
          {changes.length > 0 ? (
            <p>변경된 항목은 {changes.join(', ')}입니다.</p>
          ) : before ? (
            <p>
              표시된 설명이 같아도 파일 내용이나 담당자 답변이 달라졌을 수
              있어요.
            </p>
          ) : null}
          <p className="whitespace-pre-line wrap-anywhere">{current.request}</p>
          {current.attachments.length > 0 && (
            <p className="text-cell wrap-anywhere">
              제공 파일　
              {current.attachments.map((file) => file.path).join(', ')}
            </p>
          )}
          <p className="text-cell">
            아직 응시는 시작되지 않았어요. 새 내용을 확인한 뒤 진행해 주세요.
          </p>
          <a
            className="w-fit rounded-lg bg-ink px-5 py-3 font-semibold text-on-fill"
            href={workspaceHref(problemId, current.versionId)}
          >
            {current.number}판 확인하고 응시하기
          </a>
        </section>
      ) : (
        <p role="status">
          {failed
            ? '공개된 문제를 확인할 수 없습니다.'
            : '최신 문제를 불러오고 있습니다.'}
        </p>
      )}
      <ButtonLink href={'/problems/' + problemId}>
        문제 상세로 돌아가기
      </ButtonLink>
    </>
  );
}
