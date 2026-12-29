'use client';
import { useState, useEffect } from 'react';
import {
  createdSchema,
  publicationStatus,
  type Publication,
} from '@project-c/contracts';
import { useRouter } from 'next/navigation';
import { sendJson } from '@/lib/send-json';
import { Button, ButtonLink } from '../ui/button';
import { Dialog } from '../ui/dialog';

export function PublicationPanel({
  id,
  admin = false,
}: {
  readonly id: string;
  readonly admin?: boolean;
}) {
  const router = useRouter();
  const [item, setItem] = useState<Publication | null>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const path = '/publications/' + id;

  useEffect(() => {
    const abort = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    async function load() {
      try {
        const response = await fetch('/api' + path + (admin ? '/admin' : ''), {
          cache: 'no-store',
          signal: abort.signal,
        });
        if (!response.ok) throw new Error();
        const next = publicationStatus.parse(await response.json()).publication;
        if (abort.signal.aborted) return;
        setItem(next);
        setError('');
        if (next?.state === 'PREPARING')
          timer = setTimeout(() => void load(), 3000);
      } catch {
        if (!abort.signal.aborted) setError('공개 상태를 불러오지 못했습니다.');
      }
    }
    void load();
    return () => {
      abort.abort();
      clearTimeout(timer);
    };
  }, [path, admin, refresh]);

  async function run(action: 'revision' | 'retry' | 'restore') {
    if (busy || !item) return;
    setBusy(true);
    setError('');
    try {
      const response = await sendJson(
        'POST',
        path + '/' + action,
        action === 'restore'
          ? { currentNumber: item.currentNumber }
          : undefined,
      );
      if (!response?.ok) {
        setError(
          response?.status === 409
            ? '자료나 현재 공개판이 바뀌었을 수 있어요. 상태를 다시 확인해 주세요.'
            : '요청에 실패했습니다. 다시 시도해 주세요.',
        );
        return;
      }
      if (action === 'revision') {
        const draft = createdSchema.parse(await response.json());
        router.push('/author/' + draft.id);
        return;
      }
      setItem(publicationStatus.parse(await response.json()).publication);
      setRefresh((value) => value + 1);
    } catch {
      setError('처리 결과를 다시 확인해 주세요.');
    } finally {
      setConfirm(false);
      setBusy(false);
    }
  }

  return (
    <div className="text-cell mt-3 grid justify-items-start gap-2 wrap-anywhere">
      <p role="status">
        {item === undefined
          ? !error && '공개 상태 확인 중'
          : !item
            ? '아직 연결된 공개판이 없습니다.'
            : item.state === 'PREPARING'
              ? item.number + '판 자료를 검증하고 있습니다.'
              : item.state === 'FAILED'
                ? item.number +
                  '판 자료를 준비하지 못했습니다. ' +
                  (admin ? item.failure : '운영자에게 확인을 요청해 주세요.')
                : item.current
                  ? item.number + '판 공개 중'
                  : item.number + '판 보관 중'}
        {item && !item.current && item.currentNumber
          ? ' 현재 ' + item.currentNumber + '판을 제공하고 있습니다.'
          : ''}
      </p>
      {item && (
        <div className="flex flex-wrap gap-2">
          {item.current && (
            <ButtonLink
              size="small"
              href={'/problems/' + item.problemId}
              prefetch={false}
            >
              공개 문제 보기
            </ButtonLink>
          )}
          {item.current && !admin && (
            <Button
              size="small"
              disabled={busy}
              onClick={() => void run('revision')}
            >
              수정 초안 열기
            </Button>
          )}
          {admin && item.state === 'FAILED' && (
            <Button
              size="small"
              disabled={busy}
              onClick={() => void run('retry')}
            >
              같은 판 다시 준비
            </Button>
          )}
          {admin &&
            item.state === 'PUBLISHED' &&
            !item.current &&
            item.currentNumber && (
              <Button
                size="small"
                disabled={busy}
                onClick={() => setConfirm(true)}
              >
                이 판으로 변경
              </Button>
            )}
        </div>
      )}
      {error && (
        <p role="alert">
          {error}{' '}
          <button
            className="underline"
            disabled={busy}
            onClick={() => setRefresh((v) => v + 1)}
          >
            상태 확인
          </button>
        </p>
      )}
      {confirm && item && (
        <Dialog
          title="공개판을 변경할까요?"
          isOpen={confirm}
          onClose={() => setConfirm(false)}
        >
          <p>
            새로 시작하는 응시에는 {item.currentNumber}판 대신 {item.number}판을
            제공합니다. 이미 시작한 응시는 바뀌지 않습니다.
          </p>
          <div className="mt-4 flex justify-end gap-2">
            <Button disabled={busy} onClick={() => setConfirm(false)}>
              취소
            </Button>
            <Button
              variant="primary"
              disabled={busy}
              onClick={() => void run('restore')}
            >
              공개판 변경
            </Button>
          </div>
        </Dialog>
      )}
    </div>
  );
}
