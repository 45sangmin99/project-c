'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { z } from 'zod';
import { SubmitDialog } from '../attempt/submit-dialog';
import { Button, ButtonLink } from '../ui/button';
import { readPracticeRecord, savePracticeRecord } from './practice-record';
import {
  archiveStudio,
  createStudio,
  getMissingFiles,
  getTask,
  type Problem,
} from './solver';
import {
  CONFIRMED,
  leaveSandbox,
  PREVIEW,
  ROOM,
  sandboxRequest,
} from './sandbox';

interface Props {
  readonly problem: Problem;
  readonly language?: string;
}

function message(reason: unknown): string {
  return reason instanceof Error ? reason.message : '다시 시도해 주세요.';
}

export function SandboxWorkspace({ problem, language }: Props) {
  const router = useRouter();
  const [room, setRoom] = useState<z.infer<typeof ROOM> | null>(null);
  const [review, setReview] = useState<z.infer<typeof PREVIEW> | null>(null);
  const [warning, setWarning] = useState('');
  const [failed, setFailed] = useState(false);
  const [working, setWorking] = useState(false);
  const [now, setNow] = useState(0);
  const [retry, setRetry] = useState(0);
  const id = problem.id;
  useEffect(() => {
    let stopped = false;
    setWarning('');
    sandboxRequest('start', { problem: id, language: language ?? '' }, ROOM)
      .then((value) => {
        if (!stopped && value.problem === id) {
          setRoom(value);
          setNow(Date.now());
        }
      })
      .catch((reason) => {
        if (!stopped) setWarning(message(reason));
      });
    return () => {
      stopped = true;
    };
  }, [id, language, retry]);
  const roomId = room?.id;
  useEffect(() => {
    if (!roomId) return;
    const tick = setInterval(() => setNow(Date.now()), 1000);
    const timer = setInterval(() => {
      sandboxRequest('status', { id: roomId }, ROOM)
        .then(setRoom)
        .catch((reason) => setWarning(message(reason)));
    }, 20000);
    return () => {
      clearInterval(timer);
      clearInterval(tick);
    };
  }, [roomId]);

  async function end(): Promise<void> {
    if (
      !room ||
      working ||
      !window.confirm(
        '저장된 파일을 보관하고 IDE를 종료할까요? 이후에는 파일을 바꿀 수 없습니다. 이 탭에서 제출까지 마쳐 주세요.',
      )
    )
      return;
    setWorking(true);
    setWarning('');
    try {
      setRoom(await sandboxRequest('end', { id: room.id }, ROOM));
    } catch (reason) {
      setWarning(message(reason));
    } finally {
      setWorking(false);
    }
  }

  async function collect(): Promise<void> {
    if (!room || working) return;
    setWarning('');
    setFailed(false);
    setWorking(true);
    try {
      const preview = await sandboxRequest('preview', { id: room.id }, PREVIEW);
      if (preview.problem !== id)
        throw new Error('제출 대상이 일치하지 않습니다.');
      setReview(preview);
    } catch (reason) {
      setWarning(message(reason));
    } finally {
      setWorking(false);
    }
  }

  async function submit(): Promise<void> {
    if (!room || !review || working) return;
    setWorking(true);
    try {
      const { files, usedSeconds, submittedAt, version } = review;
      const studio = archiveStudio({
        ...createStudio(problem, room.language),
        files,
      });
      const saved = savePracticeRecord(id, {
        studio,
        usedSeconds,
        submittedAt,
        answers: null,
        sandboxVersion: version,
      });
      const record = readPracticeRecord(id);
      if (
        !saved ||
        record?.sandboxVersion !== version ||
        JSON.stringify(record.studio.files) !== JSON.stringify(files)
      ) {
        setFailed(true);
        return;
      }
      await sandboxRequest('confirm', { id: room.id, version }, CONFIRMED);
      leaveSandbox();
      router.replace('/problems/' + id + '/questions');
    } catch (reason) {
      setReview(null);
      setWarning(message(reason));
    } finally {
      setWorking(false);
    }
  }

  const remaining = room
    ? Math.max(0, Math.ceil((room.deadline - now) / 1000))
    : 0;
  const clock = [
    Math.floor(remaining / 3600),
    Math.floor(remaining / 60) % 60,
    remaining % 60,
  ]
    .map((part) => String(part).padStart(2, '0'))
    .join(':');
  return (
    <main className="container mx-auto max-w-[1050px] px-5 py-10">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-line pb-6">
        <div>
          <p className="label-field text-blue-hover">Sphinx · 개인 작업 공간</p>
          <h1 className="title-page mt-2">{problem.title}</h1>
        </div>
        {room && (
          <p className="title-section tabular-nums" aria-label="남은 시간">
            {clock}
          </p>
        )}
      </header>
      {warning && (
        <div role="alert" className="my-5 grid gap-3 rounded-panel bg-soft p-5">
          <p>{warning}</p>
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => setRetry((value) => value + 1)}>
              다시 연결하기
            </Button>
            <ButtonLink href="/problems">문제 목록</ButtonLink>
            <ButtonLink href="/sandbox">초대 확인</ButtonLink>
          </div>
        </div>
      )}
      {!room && !warning && (
        <p role="status" className="py-14 text-center">
          문제 파일과 개인 작업 공간을 준비하고 있습니다…
        </p>
      )}
      {room && (
        <div className="mt-8 grid items-start gap-8 lg:grid-cols-[1fr_330px]">
          <section className="grid gap-6">
            <h2 className="title-section">문제 설명</h2>
            <p className="text-reading">{problem.request}</p>
            <div className="whitespace-pre-wrap leading-7">
              {getTask(problem).replace(/^## /gm, '')}
            </div>
            {problem.practice && (
              <section>
                <h2 className="title-section mb-3">제출 전 확인</h2>
                <ul className="grid list-disc gap-2 pl-5">
                  {problem.practice.criteria.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </section>
            )}
          </section>
          <aside className="grid gap-4 rounded-panel border border-line p-6 lg:sticky lg:top-6">
            <h2 className="title-panel">
              VS Code {room.language && '· ' + room.language}
            </h2>
            {room.online && remaining > 0 ? (
              <>
                <p className="text-cell leading-6">
                  새 탭에서 작업하고 저장한 뒤 여기로 돌아와 제출하세요. 이 탭은
                  열어 두세요.
                </p>
                <Button
                  variant="primary"
                  onClick={() => {
                    const tab = window.open(
                      '/sandbox/open?room=' + room.id,
                      '_blank',
                    );
                    if (!tab) setWarning('새 탭 열기를 허용해 주세요.');
                  }}
                >
                  VS Code 열기
                </Button>
                <p className="text-cell leading-6">
                  터미널에서 <code>codex login --device-auth</code>로 개인
                  계정을 연결한 뒤 <code>codex</code>를 실행하세요.
                </p>
                <p className="text-cell text-muted">
                  IDE에서 30분간 입력이 없으면 종료됩니다. 로그인 정보는 작업
                  공간과 함께 삭제됩니다.
                </p>
              </>
            ) : (
              <p role="status">
                작업이 종료되었습니다. 마지막으로 저장된 파일을 확인하고
                제출하세요.
              </p>
            )}
            <div className="border-t border-line pt-4 text-cell">
              작업 폴더의 텍스트 파일 최대 300개 · 총 2MB. 제공된 읽기 전용
              자료와 숨김 파일은 제외합니다.
            </div>
            <Button onClick={collect} disabled={working}>
              {working ? '저장 확인 중…' : '제출 파일 확인하기'}
            </Button>
            {room.online && (
              <Button variant="subtle" onClick={end} disabled={working}>
                파일 보관 후 IDE 종료
              </Button>
            )}
          </aside>
        </div>
      )}
      {review && (
        <SubmitDialog
          isOpen
          files={review.files
            .filter((f) => f.text.trim())
            .map((f) => ({ path: f.name, modified: '' }))}
          missing={getMissingFiles(problem, review.files)}
          hasError={failed}
          onClose={() => {
            if (!working) setReview(null);
          }}
          onSubmit={submit}
        />
      )}
    </main>
  );
}
