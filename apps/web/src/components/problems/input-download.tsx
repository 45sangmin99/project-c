'use client';

import { useEffect, useRef, useState } from 'react';

interface InputDownloadProps {
  readonly url: string;
  readonly label: string;
}

export function InputDownload({ url, label }: InputDownloadProps) {
  const operation = useRef<AbortController | null>(null);
  const [progress, setProgress] = useState('');
  const [failed, setFailed] = useState(false);

  useEffect(() => () => operation.current?.abort(), []);

  async function download(): Promise<void> {
    if (operation.current) {
      operation.current.abort();
      return;
    }
    const controller = new AbortController();
    operation.current = controller;
    setFailed(false);
    setProgress('준비 중');
    try {
      const { createInputArchive } = await import('@/lib/practice-download');
      const response = await fetch(url, {
        signal: controller.signal,
        redirect: 'error',
      });
      if (!response.ok) throw Error('자료 목록을 열 수 없습니다.');
      const archive = await createInputArchive({
        index: await response.json(),
        signal: controller.signal,
        progress: (done, total) => setProgress(done + ' / ' + total),
      });
      controller.signal.throwIfAborted();
      const anchor = document.createElement('a');
      anchor.download = url.split('/')[2] + '-inputs.zip';
      anchor.href = URL.createObjectURL(archive);
      anchor.click();
      setTimeout(() => URL.revokeObjectURL(anchor.href), 30000);
    } catch {
      if (!controller.signal.aborted) setFailed(true);
    } finally {
      operation.current = null;
      setProgress('');
    }
  }
  return (
    <>
      <button
        type="button"
        className="cursor-pointer text-left underline underline-offset-3 hover:text-blue-hover"
        onClick={download}
      >
        {progress ? '다운로드 취소' : label}
      </button>
      {progress && (
        <span className="text-caption ms-2 text-muted">{progress}</span>
      )}
      {failed && (
        <span role="alert" className="text-chat block text-red-hover">
          자료를 받지 못했습니다. 연결 상태를 확인하고 다시 시도해 주세요.
        </span>
      )}
    </>
  );
}
