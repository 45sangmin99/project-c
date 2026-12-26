'use client';

import type { ReactNode } from 'react';
import { Button, ButtonLink } from '../ui/button';
import { ConnectButton } from './connect-button';
import { NoticeBar } from './flags/notice-bar';
import { PhoneAlert } from './phone-alert';
import { finishProctoring, useProctoring } from './proctoring-session';

interface ProctoringGateProps {
  /** 감독을 켠 시험이면 준비 화면의 주소를 넣는다. 감독을 시작하지 않으면 풀 수 없다. */
  readonly requiredFrom?: string;
  /** 창에 꽉 차는 화면이면 켠다. 휴대폰 알림이 뜨면 그만큼 화면의 높이를 줄인다. */
  readonly isFullHeight?: boolean;
  readonly children: ReactNode;
}

/** 웹캠이나 화면 공유가 끊기면 다시 연결할 때까지 화면을 가린다. 휴대폰이 끊긴 것은 PhoneAlert가 알리기만 한다. */
export function ProctoringGate({
  requiredFrom,
  isFullHeight = false,
  children,
}: ProctoringGateProps) {
  const { active, isLoaded, streams, phone } = useProctoring();

  if (requiredFrom !== undefined && !active) {
    return (
      isLoaded && (
        <Cover title="응시 준비를 먼저 마쳐 주세요">
          <p className="mt-2 mb-6 leading-[1.7]">
            이 시험은 화면, 웹캠, 휴대폰 카메라를 녹화합니다. 준비 화면에서
            연결한 다음 시작할 수 있습니다.
          </p>
          <ButtonLink href={requiredFrom} variant="primary">
            응시 준비로 가기
          </ButtonLink>
        </Cover>
      )
    );
  }

  const isBlocked = active !== null && !(streams.screen && streams.camera);
  return (
    <div className={isFullHeight ? 'flex h-dvh flex-col' : 'contents'}>
      {active && !isBlocked && (phone === 'lost' || phone === 'camera-off') && (
        <PhoneAlert sessionId={active.id} status={phone} />
      )}
      <NoticeBar />
      {/* 화면을 가려도 남은 시간은 그대로 흘러야 하므로 풀이 화면을 지우지 않는다. */}
      <div
        className={isFullHeight ? 'min-h-0 flex-1 *:first:h-full!' : 'contents'}
        inert={isBlocked}
      >
        {children}
      </div>
      {isBlocked && (
        <Cover title="감독 녹화가 끊겼습니다">
          <p className="mt-2 mb-6 leading-[1.7]">
            모두 다시 연결하면 이어서 풀 수 있습니다.{' '}
            <strong className="font-[670] text-ink">
              제한 시간은 계속 흐릅니다.
            </strong>
          </p>
          <div className="grid gap-4">
            {!streams.screen && (
              <ConnectButton channel="screen">
                전체 화면 다시 공유하기
              </ConnectButton>
            )}
            {!streams.camera && (
              <ConnectButton channel="camera">
                웹캠과 마이크 다시 연결하기
              </ConnectButton>
            )}
            {active.mode === 'practice' && (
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

function Cover({ title, children }: CoverProps) {
  return (
    <div
      role="alertdialog"
      aria-label={title}
      className="fixed inset-0 z-(--z-skip) grid place-items-center overflow-y-auto bg-surface px-6 py-10"
    >
      <div className="w-full max-w-[460px]">
        <h2 className="title-page">{title}</h2>
        {children}
      </div>
    </div>
  );
}
