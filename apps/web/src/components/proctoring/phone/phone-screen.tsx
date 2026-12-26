'use client';

import { IconCameraRotate, IconCircleCheck } from '@tabler/icons-react';
import { useEffect, type ReactNode } from 'react';
import { BrandMark } from '../../ui/brand-mark';
import { Button } from '../../ui/button';
import { Icon } from '../../ui/icon';
import { type PhonePhase, getPhonePhase } from './phone-phase';
import { PhonePreview } from './phone-preview';
import {
  openPhone,
  type PhoneState,
  retryConnection,
  switchCamera,
  turnOnCamera,
  usePhone,
} from './phone-session';

/** QR 코드로 여는 화면. 시험이 끝날 때까지 켜 두고 옆모습을 찍는다. */
export function PhoneScreen() {
  const state = usePhone();
  const phase = getPhonePhase(state);

  useEffect(openPhone, []);

  useEffect(() => {
    if (phase !== 'recording' && phase !== 'sending') {
      return;
    }
    function askBeforeLeaving(event: BeforeUnloadEvent): void {
      event.preventDefault();
    }
    addEventListener('beforeunload', askBeforeLeaving);
    return () => removeEventListener('beforeunload', askBeforeLeaving);
  }, [phase]);

  return (
    <>
      <header className="border-b border-line bg-surface">
        <div className="container flex min-h-14 items-center">
          <span className="label-brand inline-flex items-center gap-[9px] text-[1.25rem] whitespace-nowrap text-(--brand-ink)">
            <BrandMark />
            AI 백준
          </span>
        </div>
      </header>
      <main className="mx-auto w-full max-w-[560px] px-[18px] pt-6 pb-10">
        <PhaseContent phase={phase} state={state} />
      </main>
    </>
  );
}

interface PhaseContentProps {
  readonly phase: PhonePhase;
  readonly state: PhoneState;
}

function PhaseContent({ phase, state }: PhaseContentProps) {
  switch (phase) {
    case 'unsupported':
      return (
        <Message title="이 화면에서는 카메라를 쓸 수 없습니다">
          메신저 같은 앱 안에서 열었다면, 휴대폰의 기본 카메라로 QR 코드를 다시
          찍어 Safari나 Chrome에서 열어 주세요.
        </Message>
      );
    case 'no-code':
      return (
        <Message title="컴퓨터 화면의 QR 코드를 찍어 주세요">
          QR 코드는 한 번만 쓸 수 있고 3분이 지나면 바뀝니다. 컴퓨터 화면에서 새
          QR 코드를 만들어 다시 찍어 주세요.
        </Message>
      );
    case 'unreachable':
      return (
        <Message title="연결하지 못했습니다">
          휴대폰의 네트워크를 확인하고 다시 눌러 주세요.
          <Action onClick={retryConnection}>다시 연결하기</Action>
        </Message>
      );
    case 'connecting':
      return (
        <Message title="연결하고 있습니다">
          {state.isOnline
            ? '잠시만 기다려 주세요.'
            : '네트워크가 끊겼습니다. 돌아오면 저절로 이어집니다.'}
        </Message>
      );
    case 'revoked':
      return (
        <Message title="이 휴대폰의 연결이 끝났습니다">
          다른 휴대폰을 연결했거나 응시 준비를 취소했습니다. 이 휴대폰을 다시
          쓰려면 컴퓨터 화면에서 새 QR 코드를 만들어 찍어 주세요.
        </Message>
      );
    case 'camera':
      return (
        <Message title="카메라를 켜 주세요">
          시험을 보는 옆모습을 녹화합니다. 소리는 녹음하지 않습니다.{' '}
          {state.session?.startedAt
            ? '시험이 진행 중이라 카메라를 켜면 바로 녹화합니다.'
            : '컴퓨터에서 시작하기를 누르기 전에는 녹화하지 않습니다.'}
          <Action
            isDisabled={state.isCameraOpening}
            onClick={() => turnOnCamera()}
          >
            카메라 켜기
          </Action>
          <p role="alert" className="text-chat mt-3 text-red empty:hidden">
            {state.cameraError}
          </p>
        </Message>
      );
    case 'waiting':
      return (
        <Filming state={state} title="시작을 기다리고 있습니다">
          모니터, 상반신, 손이 모두 보이게 옆에 세워 두고 충전기를 연결해
          주세요. 컴퓨터에서 시작하기를 누르면 녹화를 시작합니다.
        </Filming>
      );
    case 'recording':
      return (
        <Filming
          state={state}
          title={state.isCameraLive ? '녹화 중입니다' : '녹화가 멈췄습니다'}
          isRecording={state.isCameraLive}
        >
          제출 후 질문이 끝날 때까지 그대로 두세요. 다른 앱으로 넘어가거나
          화면을 끄면 녹화가 끊깁니다.
        </Filming>
      );
    case 'sending':
      return (
        <Message title="남은 영상을 보내고 있습니다">
          다 보낼 때까지 이 화면을 닫지 마세요.
          {state.upload.pendingCount > 0 &&
            ` ${state.upload.pendingCount}개가 남았습니다.`}
          {state.upload.isRetrying &&
            ' 네트워크가 불안정해 다시 보내고 있습니다.'}
        </Message>
      );
    case 'done':
      return (
        <Message
          title="이제 닫아도 됩니다"
          icon={
            <Icon
              icon={IconCircleCheck}
              size={34}
              className="mb-3 text-pass-ink"
            />
          }
        >
          촬영을 마쳤고 영상을 모두 보냈습니다.
        </Message>
      );
    default:
      throw new Error(`처리하지 않은 단계: ${phase satisfies never}`);
  }
}

interface MessageProps {
  readonly title: string;
  readonly icon?: ReactNode;
  readonly children: ReactNode;
}

function Message({ title, icon, children }: MessageProps) {
  return (
    <div className="pt-6">
      {icon}
      <h1 role="status" className="title-page">
        {title}
      </h1>
      <div className="mt-2 leading-[1.7]">{children}</div>
    </div>
  );
}

interface ActionProps {
  readonly isDisabled?: boolean;
  readonly onClick: () => Promise<void>;
  readonly children: string;
}

function Action({ isDisabled = false, onClick, children }: ActionProps) {
  return (
    <Button
      variant="primary"
      size="large"
      className="mt-6 w-full"
      disabled={isDisabled}
      onClick={() => {
        onClick().catch(reportError);
      }}
    >
      {children}
    </Button>
  );
}

interface FilmingProps {
  readonly state: PhoneState;
  readonly title: string;
  readonly isRecording?: boolean;
  readonly children: ReactNode;
}

/** 찍히는 모습을 보며 휴대폰의 자리를 맞춘다. */
function Filming({
  state: {
    stream,
    isCameraLive,
    isCameraOpening,
    isOnline,
    isScreenKeptOn,
    upload,
  },
  title,
  isRecording = false,
  children,
}: FilmingProps) {
  return (
    <>
      <h1 role="status" className="title-page flex items-center gap-2.5">
        {isRecording && (
          <span aria-hidden="true" className="size-3 rounded-round bg-red" />
        )}
        {title}
      </h1>
      <div className="mt-4">{stream && <PhonePreview stream={stream} />}</div>
      <div role="alert" className="text-chat mt-3 grid gap-1.5 text-red">
        {!isCameraLive && (
          <p>카메라가 멈췄습니다. 돌아오지 않으면 카메라를 다시 켜 주세요.</p>
        )}
        {!isOnline && (
          <p>
            네트워크가 끊겼습니다. 영상은 휴대폰에 두었다가 연결되면 보냅니다.
          </p>
        )}
      </div>
      <p className="mt-3 leading-[1.7]">{children}</p>
      {!isScreenKeptOn && (
        <p className="mt-2 leading-[1.7]">
          이 휴대폰은 화면이 저절로 꺼질 수 있습니다. 설정에서 자동 잠금을 꺼
          주세요.
        </p>
      )}
      <div className="mt-5 flex flex-wrap items-center gap-3">
        <Button
          disabled={isCameraOpening}
          onClick={() => {
            switchCamera().catch(reportError);
          }}
        >
          <Icon icon={IconCameraRotate} />
          앞뒤 카메라 바꾸기
        </Button>
        {!isCameraLive && (
          <Button
            variant="primary"
            disabled={isCameraOpening}
            onClick={() => {
              turnOnCamera().catch(reportError);
            }}
          >
            카메라 다시 켜기
          </Button>
        )}
        {upload.pendingCount > 0 && (
          <span className="text-caption text-muted tabular-nums">
            보낼 영상 {upload.pendingCount}개
          </span>
        )}
      </div>
    </>
  );
}
