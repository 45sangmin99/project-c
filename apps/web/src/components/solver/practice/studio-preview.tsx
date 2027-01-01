'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { Button, ButtonLink } from '../../ui/button';

interface StudioPreviewProps {
  readonly src: string;
  readonly title: string;
  readonly problemHref: string;
  readonly resultHref: string;
}

/** 응시 API와 연결하지 않는다. 임시 나가기 중에도 원본 화면과 작성 내용을 유지한다. */
export function StudioPreview({
  src,
  title,
  problemHref,
  resultHref,
}: StudioPreviewProps) {
  const router = useRouter();
  const frame = useRef<HTMLIFrameElement>(null);
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    function receive(event: MessageEvent<unknown>) {
      const sender = frame.current?.contentWindow;
      if (
        !sender ||
        event.source !== sender ||
        event.origin !== location.origin
      ) {
        return;
      }
      switch (event.data) {
        case 'pause':
          setPaused(true);
          break;
        case 'close':
          router.replace(problemHref);
          break;
        case 'report':
          router.replace(resultHref);
          break;
      }
    }
    window.addEventListener('message', receive);
    return () => window.removeEventListener('message', receive);
  }, [problemHref, resultHref, router]);

  return (
    <main className="relative h-dvh w-full overflow-hidden bg-surface">
      <iframe
        ref={frame}
        title={title + ' 자유 연습'}
        src={src}
        inert={paused}
        className="absolute inset-0 block size-full border-0"
      />
      {paused && (
        <section className="absolute inset-0 grid place-content-center gap-4 bg-surface px-6 text-center">
          <h1 className="title-dialog">{title}</h1>
          <p className="text-reading">
            남은 시간은 계속 흐릅니다. 이 화면을 벗어나면 연습 내용은
            사라집니다.
          </p>
          <div className="flex flex-wrap justify-center gap-2">
            <ButtonLink href={problemHref} prefetch={false}>
              문제 상세로
            </ButtonLink>
            <Button variant="primary" onClick={() => setPaused(false)}>
              연습 이어 풀기
            </Button>
          </div>
        </section>
      )}
    </main>
  );
}
