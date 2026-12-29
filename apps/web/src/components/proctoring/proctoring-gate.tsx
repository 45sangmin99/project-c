'use client';

import { type ReactNode, useId, useLayoutEffect, useRef } from 'react';
import { Button, ButtonLink } from '../ui/button';
import { CameraPreview } from './camera-preview';
import { ConnectButton } from './connect-button';
import { CoverClock } from './cover-clock';
import { findCoverReason } from './cover-reason';
import { NoticeBar } from './flags/notice-bar';
import { FullscreenButton } from './fullscreen-button';
import { PhoneAlert } from './phone-alert';
import { finishProctoring, useProctoring } from './proctoring-session';

interface ProctoringGateProps {
  /** 감독을 켠 시험이면 넣는다. 이 문제의 시험 감독을 시작하지 않으면 풀 수 없다. */
  readonly requiredExam?: {
    readonly problemId: string;
    readonly prepareHref: string;
  };
  /** 창에 꽉 차는 화면이면 켠다. 휴대폰 알림이 뜨면 그만큼 화면의 높이를 줄인다. */
  readonly isFullHeight?: boolean;
  readonly children: ReactNode;
}

/**
 * 웹캠이나 화면 공유가 끊기면 다시 연결할 때까지 화면을 가린다. 기업 시험에서는 모니터가 늘어나거나, 전체 화면이
 * 풀리거나, 웹캠에서 얼굴이 사라져도 가린다. 휴대폰이 끊긴 것은 PhoneAlert가 알리기만 한다.
 */
export function ProctoringGate({
  requiredExam,
  isFullHeight = false,
  children,
}: ProctoringGateProps) {
  const proctoring = useProctoring();
  const { active, isLoaded, streams, phone } = proctoring;

  // 연습이나 다른 문제의 감독으로는 풀 수 없다. 연습은 녹화하지 않는다.
  if (
    requiredExam &&
    !(active?.mode === 'exam' && active.problemId === requiredExam.problemId)
  ) {
    return (
      isLoaded && (
        <Cover title="응시 준비를 먼저 마쳐 주세요">
          <p className="mt-2 mb-6 leading-[1.7]">
            이 시험은 화면, 웹캠, 휴대폰 카메라를 녹화합니다. 준비 화면에서
            연결하고 얼굴 사진, 신분증, 책상, 주변, 배치를 마친 다음 시작할 수
            있습니다.
          </p>
          <ButtonLink
            href={requiredExam.prepareHref}
            variant="primary"
            onClick={() => {
              // 연습하며 켠 화면과 웹캠을 먼저 끈다.
              if (active?.mode === 'practice') {
                finishProctoring().catch(reportError);
              }
            }}
          >
            응시 준비로 가기
          </ButtonLink>
        </Cover>
      )
    );
  }

  const coverReason = findCoverReason(proctoring);
  const isBlocked = coverReason !== null;
  return (
    <div className={isFullHeight ? 'flex h-dvh flex-col' : 'contents'}>
      {active && !isBlocked && (phone === 'lost' || phone === 'camera-off') && (
        <PhoneAlert
          sessionId={active.id}
          status={phone}
          isPractice={active.mode === 'practice'}
        />
      )}
      <NoticeBar />
      {/* 화면을 가려도 남은 시간은 그대로 흘러야 하므로 풀이 화면을 지우지 않는다. */}
      <div
        // 바탕화면은 fixed라서 알림이 차지한 자리만큼 내려오도록 기준을 이 상자로 바꾼다.
        className={
          isFullHeight
            ? 'min-h-0 flex-1 contain-layout *:first:h-full!'
            : 'contents'
        }
        inert={isBlocked}
      >
        {children}
      </div>
      {coverReason === 'extra-monitor' && (
        <Cover title="모니터가 두 대 이상입니다">
          <p className="mt-2 leading-[1.7]">
            한 대만 남기고 연결을 끊으면 저절로 이어서 풀 수 있습니다.
          </p>
          <CoverClock />
        </Cover>
      )}
      {coverReason === 'not-fullscreen' && (
        <Cover title="전체 화면이 아닙니다">
          <p className="mt-2 leading-[1.7]">
            시험은 전체 화면에서만 풀 수 있습니다.
          </p>
          <CoverClock />
          <div className="mt-6">
            <FullscreenButton />
          </div>
        </Cover>
      )}
      {coverReason === 'face-away' && streams.camera && (
        <Cover title="웹캠에 얼굴이 보이지 않습니다">
          <p className="mt-2 leading-[1.7]">
            얼굴이 다시 나오면 저절로 이어서 풀 수 있습니다.
          </p>
          <CoverClock />
          <CameraPreview stream={streams.camera} />
        </Cover>
      )}
      {coverReason === 'disconnected' && (
        <Cover
          title={
            active?.mode === 'practice'
              ? '화면이나 웹캠 연결이 끊겼습니다'
              : '감독 녹화가 끊겼습니다'
          }
        >
          <p className="mt-2 leading-[1.7]">
            모두 다시 연결하면 이어서 풀 수 있습니다.
          </p>
          <CoverClock />
          <div className="mt-6 grid gap-4">
            {!streams.screen && (
              <ConnectButton channels={['screen']}>
                전체 화면 다시 공유하기
              </ConnectButton>
            )}
            {!streams.camera && (
              <ConnectButton channels={['camera']}>
                웹캠과 마이크 다시 연결하기
              </ConnectButton>
            )}
            {active?.mode === 'practice' && (
              <div>
                <Button
                  onClick={() => {
                    finishProctoring().catch(reportError);
                  }}
                >
                  감독을 끄고 계속 풀기
                </Button>
              </div>
            )}
          </div>
        </Cover>
      )}
    </div>
  );
}

interface CoverProps {
  readonly title: string;
  readonly children: ReactNode;
}

/** 열려 있던 제출 창 같은 대화상자까지 덮도록 가장 위의 대화상자로 연다. Esc로 닫을 수 없다. */
function Cover({ title, children }: CoverProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const focusedRef = useRef<Element>(null);
  const titleId = useId();

  // 얼굴이 돌아오면 저절로 닫히므로, 쓰던 자리에서 바로 이어 쓸 수 있게 초점을 돌려준다.
  useLayoutEffect(() => {
    focusedRef.current ??= document.activeElement;
    const focused = focusedRef.current;
    dialogRef.current?.showModal();
    return () => {
      if (focused instanceof HTMLElement) {
        // 풀이 화면의 inert가 풀린 다음이어야 한다.
        queueMicrotask(() => focused.focus());
      }
    };
  }, []);

  return (
    <dialog
      ref={dialogRef}
      role="alertdialog"
      aria-labelledby={titleId}
      closedby="none"
      className="fixed inset-0 m-0 grid size-full max-h-none max-w-none place-items-center overflow-y-auto border-0 bg-surface px-6 py-10 text-body"
    >
      <div className="w-full max-w-[460px]">
        <h2 id={titleId} className="title-page">
          {title}
        </h2>
        {children}
      </div>
    </dialog>
  );
}
