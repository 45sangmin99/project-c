'use client';

import { IconCameraRotate, IconCircleCheck } from '@tabler/icons-react';
import { useEffect, type ReactNode } from 'react';
import { joinClassNames } from '@/lib/class-names';
import { BrandMark } from '../../ui/brand-mark';
import { Button } from '../../ui/button';
import { Icon } from '../../ui/icon';
import { DeskStep } from '../desk/desk-step';
import { PlacementStep } from '../desk/placement-step';
import {
  hasFinishedDesk,
  hasFinishedPlacement,
  hasFinishedSurroundings,
} from '../desk/preparation-progress';
import { SurroundingsStep } from '../desk/surroundings-step';
import { IdCardStep } from '../identity/id-card-step';
import { prepareVision } from '../vision/phone-vision';
import { CaptureLayout } from './capture-layout';
import { PHONE_LABELS } from './phone-labels';
import {
  type PhonePhase,
  getPhonePhase,
  getVisionTask,
  hasSentAll,
} from './phone-phase';
import { PhonePreview } from './phone-preview';
import {
  closeDesk,
  closeIdCard,
  closePlacement,
  closeSurroundings,
  confirmIdCardPutAway,
  finishIdCard,
  openDesk,
  openIdCard,
  openPhone,
  openPlacement,
  openSurroundings,
  type PhoneState,
  refreshPhotos,
  retryConnection,
  switchCamera,
  takeOutIdCard,
  takePendingShot,
  turnOnCamera,
  usePhone,
} from './phone-session';

/** 카메라 화면이나 찍은 사진이 나오는 단계 */
const CAMERA_PHASES: readonly PhonePhase[] = [
  'id-card',
  'desk',
  'surroundings',
  'placement',
  'waiting',
  'recording',
];

/** QR 코드로 여는 화면. 시험이 끝날 때까지 켜 두고 옆모습을 찍는다. */
export function PhoneScreen() {
  const state = usePhone();
  const phase = getPhonePhase(state);
  const title = getTitle(phase, state);
  const visionTask = getVisionTask(phase, state);
  /** 휴대폰을 눕히면 카메라 화면을 크게 보여 준다. */
  const hasWideCamera = CAMERA_PHASES.includes(phase);
  const isPractice = state.session?.mode === 'practice';
  const isUnsafeToClose =
    (phase === 'recording' && !isPractice) ||
    phase === 'sending' ||
    (phase === 'replaced' && !hasSentAll(state));

  useEffect(openPhone, []);

  // 사진을 찍기 전에 확인할 모델을 받아 두고, 녹화하는 동안에는 메모리를 돌려준다.
  useEffect(() => prepareVision(visionTask), [visionTask]);

  useEffect(() => {
    if (!isUnsafeToClose) {
      return;
    }
    function askBeforeLeaving(event: BeforeUnloadEvent): void {
      event.preventDefault();
    }
    addEventListener('beforeunload', askBeforeLeaving);
    return () => removeEventListener('beforeunload', askBeforeLeaving);
  }, [isUnsafeToClose]);

  return (
    <>
      <header
        className={joinClassNames(
          'border-b border-line bg-surface',
          hasWideCamera && 'landscape-phone:hidden',
        )}
      >
        <div className="container flex min-h-14 items-center">
          <span className="label-brand inline-flex items-center gap-[9px] text-[1.25rem] whitespace-nowrap text-(--brand-ink)">
            <BrandMark />
            AI 백준
          </span>
        </div>
      </header>
      <main
        className={joinClassNames(
          'mx-auto w-full max-w-[560px] px-[18px] pt-6 pb-10',
          hasWideCamera &&
            'landscape-phone:max-w-none landscape-phone:pt-3 landscape-phone:pb-3',
        )}
      >
        {/* 단계가 바뀌면 화면 읽기 프로그램이 새 제목을 읽는다. */}
        <p role="status" className="sr-only">
          {title}
        </p>
        {isPractice && (
          <p className="text-chat mb-4 rounded-control bg-soft px-4 py-2.5 text-ink">
            연습입니다. 사진과 영상은 이 휴대폰에서만 확인하고 버립니다.
          </p>
        )}
        <PhaseContent phase={phase} title={title} state={state} />
      </main>
    </>
  );
}

function getTitle(phase: PhonePhase, state: PhoneState): string {
  switch (phase) {
    case 'unsupported':
      return '이 화면에서는 카메라를 쓸 수 없습니다';
    case 'no-code':
      return '컴퓨터 화면의 QR 코드를 찍어 주세요';
    case 'unreachable':
      return '연결하지 못했습니다';
    case 'connecting':
      return '연결하고 있습니다';
    case 'replaced':
      return '다른 휴대폰으로 바꿨습니다';
    case 'revoked':
      return '이 휴대폰의 연결이 끝났습니다';
    case 'camera':
      return '카메라를 켜 주세요';
    case 'id-card':
      return '신분증을 찍어 주세요';
    case 'id-card-out':
      return '신분증을 치워 주세요';
    case 'desk':
      return '책상을 치워 주세요';
    case 'surroundings':
      return '주변을 찍어 주세요';
    case 'placement':
      return '휴대폰을 옆에 세워 주세요';
    case 'waiting':
      return '시작을 기다리고 있습니다';
    case 'recording':
      if (state.session?.mode === 'practice') {
        return isFilming(state) ? '연습 중입니다' : '카메라가 멈췄습니다';
      }
      return isFilming(state) ? '녹화 중입니다' : '녹화가 멈췄습니다';
    case 'sending':
      return '남은 영상을 보내고 있습니다';
    case 'done':
      return '이제 닫아도 됩니다';
    default:
      throw new Error(`처리하지 않은 단계: ${phase satisfies never}`);
  }
}

function isFilming({ isCameraLive, hasRecorderFailed }: PhoneState): boolean {
  return isCameraLive && !hasRecorderFailed;
}

interface PhaseContentProps {
  readonly phase: PhonePhase;
  readonly title: string;
  readonly state: PhoneState;
}

function PhaseContent({ phase, title, state }: PhaseContentProps) {
  const isPractice = state.session?.mode === 'practice';
  switch (phase) {
    case 'unsupported':
      return (
        <Message title={title}>
          메신저 같은 앱 안에서 열었다면, 휴대폰의 기본 카메라로 QR 코드를 다시
          찍어 Safari나 Chrome에서 열어 주세요. iPhone은 iOS 16.4 이상이어야
          합니다.
        </Message>
      );
    case 'no-code':
      return (
        <Message title={title}>
          QR 코드는 한 번만 쓸 수 있고 3분이 지나면 바뀝니다. 컴퓨터 화면에서 새
          QR 코드를 만들어 다시 찍어 주세요.
        </Message>
      );
    case 'unreachable':
      return (
        <Message title={title}>
          휴대폰의 네트워크를 확인하고 다시 눌러 주세요.
          <Action onClick={retryConnection}>다시 연결하기</Action>
        </Message>
      );
    case 'connecting':
      return (
        <Message title={title}>
          {state.isOnline
            ? '잠시만 기다려 주세요.'
            : '네트워크가 끊겼습니다. 돌아오면 저절로 이어집니다.'}
        </Message>
      );
    case 'replaced':
      return (
        <Message title={title}>
          {hasSentAll(state)
            ? '바꾸기 전에 찍은 영상 중 더 보낼 것이 없습니다. 이제 닫아도 됩니다.'
            : '바꾸기 전에 찍은 영상을 보내고 있습니다. 다 보낼 때까지 이 화면을 닫지 마세요.'}
          <PendingCount upload={state.upload} />
          <p className="mt-3">
            이 휴대폰을 다시 쓰려면 컴퓨터 화면에서 새 QR 코드를 만들어 찍어
            주세요.
          </p>
        </Message>
      );
    case 'revoked':
      return (
        <Message title={title}>
          연습을 마쳤거나 응시 준비를 취소했습니다. 카메라는 껐습니다. 다시
          준비하려면 컴퓨터 화면에 나온 새 QR 코드를 찍어 주세요.
        </Message>
      );
    case 'camera':
      return (
        <Message title={title}>
          {isPractice
            ? '시험처럼 신분증, 책상, 주변을 찍고 옆에 세워 둡니다.'
            : state.session?.startedAt
              ? '시험을 보는 옆모습을 녹화합니다. 소리는 녹음하지 않습니다. 시험이 진행 중이라 카메라를 켜면 바로 녹화합니다. 신분증처럼 개인정보가 보이는 물건을 먼저 치우고 눌러 주세요.'
              : '시험을 보는 옆모습을 녹화합니다. 소리는 녹음하지 않습니다. 컴퓨터에서 시작하기를 누르기 전에는 녹화하지 않습니다.'}
          <Action
            isDisabled={state.isCameraOpening}
            onClick={() => turnOnCamera()}
          >
            {PHONE_LABELS.turnOnCamera}
          </Action>
          <p role="alert" className="text-chat mt-3 text-red empty:hidden">
            {state.cameraError}
          </p>
        </Message>
      );
    case 'id-card':
      return (
        state.session && (
          <IdCardStep
            sessionId={state.session.id}
            isPractice={isPractice}
            stream={state.stream}
            isCameraLive={state.isCameraLive}
            cameraControls={<CameraControls state={state} />}
            leaveLabel={getIdCardLeaveLabel(state)}
            onTakeOut={takeOutIdCard}
            onLeave={closeIdCard}
            onUploaded={finishIdCard}
          />
        )
      );
    case 'id-card-out':
      return (
        <Message title={title}>
          {isPractice
            ? '실제 시험에서는 시작하면 카메라에 보이는 것을 그대로 녹화합니다.'
            : state.session?.startedAt
              ? '시험이 시작되었지만, 신분증이 녹화되지 않도록 아직 녹화하지 않고 있습니다.'
              : '시작하면 카메라에 보이는 것을 그대로 녹화합니다.'}{' '}
          신분증을 카메라에 보이지 않는 곳에 치운 다음 눌러 주세요.
          <Button
            variant="primary"
            size="large"
            className="mt-6 w-full"
            onClick={confirmIdCardPutAway}
          >
            {PHONE_LABELS.confirmIdCardPutAway}
          </Button>
        </Message>
      );
    case 'desk':
      return (
        state.session && (
          <DeskStep
            sessionId={state.session.id}
            isPractice={isPractice}
            stream={state.stream}
            isCameraLive={state.isCameraLive}
            photos={state.photos}
            cameraControls={<CameraControls state={state} />}
            leaveLabel={getLeaveLabel(
              state,
              hasFinishedDesk(state.photos),
              '찍은 책상 사진 그대로 쓰기',
              PHONE_LABELS.leaveDesk,
            )}
            isIdCardOut={state.isIdCardOut}
            onIdCardPutAway={confirmIdCardPutAway}
            onLeave={closeDesk}
            onChanged={refreshPhotos}
          />
        )
      );
    case 'surroundings':
      return (
        state.session && (
          <SurroundingsStep
            sessionId={state.session.id}
            isPractice={isPractice}
            stream={state.stream}
            isCameraLive={state.isCameraLive}
            cameraControls={<CameraControls state={state} />}
            leaveLabel={getLeaveLabel(
              state,
              hasFinishedSurroundings(state.photos),
              '찍은 영상 그대로 쓰기',
              PHONE_LABELS.leaveSurroundings,
            )}
            onLeave={closeSurroundings}
            onChanged={refreshPhotos}
          />
        )
      );
    case 'placement':
      return (
        state.session && (
          <PlacementStep
            sessionId={state.session.id}
            isPractice={isPractice}
            stream={state.stream}
            isCameraLive={state.isCameraLive}
            shotId={state.pendingShotId}
            onShotTaken={takePendingShot}
            cameraControls={<CameraControls state={state} />}
            leaveLabel={getLeaveLabel(
              state,
              hasFinishedPlacement(state.photos),
              '찍은 배치 사진 그대로 쓰기',
              PHONE_LABELS.leavePlacement,
            )}
            onLeave={closePlacement}
            onChanged={refreshPhotos}
          />
        )
      );
    case 'waiting':
      return (
        <Filming state={state} title={title}>
          모니터, 상반신, 손이 계속 보이게 이 자리에 그대로 두세요. 컴퓨터에서
          시작하기를 누르면 {isPractice ? '연습을' : '녹화를'} 시작합니다.
        </Filming>
      );
    case 'recording':
      return (
        <Filming
          state={state}
          title={title}
          isRecording={isFilming(state) && !isPractice}
        >
          제출 후 질문이 끝날 때까지 그대로 두세요.{' '}
          {isPractice
            ? '실제 시험에서는 이때 옆모습을 녹화합니다.'
            : '다른 앱으로 넘어가거나 화면을 끄면 녹화가 끊깁니다.'}
        </Filming>
      );
    case 'sending':
      return (
        <Message title={title}>
          다 보낼 때까지 이 화면을 닫지 마세요.
          <PendingCount upload={state.upload} />
        </Message>
      );
    case 'done':
      return (
        <Message
          title={title}
          icon={
            <Icon
              icon={IconCircleCheck}
              size={34}
              className="mb-3 text-pass-ink"
            />
          }
        >
          {state.hasUnreadVideo
            ? '촬영을 마쳤습니다. 휴대폰에 저장해 둔 영상을 읽지 못해 일부를 보내지 못했을 수 있습니다.'
            : '촬영을 마쳤고 더 보낼 영상이 없습니다.'}
        </Message>
      );
    default:
      throw new Error(`처리하지 않은 단계: ${phase satisfies never}`);
  }
}

/** 신분증을 찍지 않고 넘어가는 버튼의 이름. 기업 시험에서 올린 적이 없으면 넘어갈 수 없다. */
function getIdCardLeaveLabel({ idCard, session }: PhoneState): string | null {
  if (idCard === 'uploaded') {
    return '찍은 신분증 그대로 쓰기';
  }
  return session?.mode === 'practice' ? PHONE_LABELS.leaveIdCard : null;
}

/** 이미 마친 단계는 그대로 두고 나갈 수 있고, 연습에서는 건너뛸 수 있다. */
function getLeaveLabel(
  { session }: PhoneState,
  isFinished: boolean,
  keepLabel: string,
  skipLabel: string,
): string | null {
  if (isFinished) {
    return keepLabel;
  }
  return session?.mode === 'practice' ? skipLabel : null;
}

interface PendingCountProps {
  readonly upload: PhoneState['upload'];
}

function PendingCount({
  upload: { pendingCount, isRetrying },
}: PendingCountProps) {
  return (
    pendingCount > 0 && (
      <span>
        {` ${pendingCount}개가 남았습니다.`}
        {isRetrying && ' 네트워크가 불안정해 다시 보내고 있습니다.'}
      </span>
    )
  );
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
      <h1 className="title-page">{title}</h1>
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
  state,
  title,
  isRecording = false,
  children,
}: FilmingProps) {
  const {
    session,
    stream,
    isCameraLive,
    hasRecorderFailed,
    isOnline,
    isScreenKeptOn,
    idCard,
    photos,
    upload,
  } = state;
  return (
    <CaptureLayout
      guide={
        <h1 className="title-page flex items-center gap-2.5">
          {isRecording && (
            <span aria-hidden="true" className="size-3 rounded-round bg-red" />
          )}
          {title}
        </h1>
      }
      media={stream && <PhonePreview stream={stream} />}
    >
      <div role="alert" className="text-chat mt-3 grid gap-1.5 text-red">
        {!isCameraLive && (
          <p>카메라가 멈췄습니다. 돌아오지 않으면 카메라를 다시 켜 주세요.</p>
        )}
        {hasRecorderFailed && (
          <p>
            이 브라우저가 영상을 만들지 못했습니다. 카메라를 다시 켜고, 계속 안
            되면 다른 브라우저로 QR 코드를 찍어 주세요.
          </p>
        )}
        {!isOnline && (
          <p>
            {session?.mode === 'practice'
              ? '네트워크가 끊겼습니다. 돌아오면 저절로 이어집니다.'
              : '네트워크가 끊겼습니다. 영상은 휴대폰에 두었다가 연결되면 보냅니다.'}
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
        <CameraControls state={state} />
        {session?.startedAt === null && (
          <>
            <Button onClick={openIdCard}>
              {idCard === 'uploaded' ? '신분증 다시 찍기' : '신분증 찍기'}
            </Button>
            <Button onClick={openDesk}>
              {hasFinishedDesk(photos) ? '책상 다시 찍기' : '책상 찍기'}
            </Button>
            <Button onClick={openSurroundings}>
              {hasFinishedSurroundings(photos) ? '주변 다시 찍기' : '주변 찍기'}
            </Button>
            <Button onClick={openPlacement}>
              {hasFinishedPlacement(photos) ? '배치 다시 찍기' : '배치 맞추기'}
            </Button>
          </>
        )}
        {upload.pendingCount > 0 && (
          <span className="text-caption text-muted tabular-nums">
            보낼 영상 {upload.pendingCount}개
          </span>
        )}
      </div>
    </CaptureLayout>
  );
}

interface CameraControlsProps {
  readonly state: PhoneState;
}

function CameraControls({ state }: CameraControlsProps) {
  return (
    <>
      <Button
        disabled={state.isCameraOpening}
        onClick={() => {
          switchCamera().catch(reportError);
        }}
      >
        <Icon icon={IconCameraRotate} />
        앞뒤 카메라 바꾸기
      </Button>
      {!isFilming(state) && (
        <Button
          variant="primary"
          disabled={state.isCameraOpening}
          onClick={() => {
            turnOnCamera().catch(reportError);
          }}
        >
          카메라 다시 켜기
        </Button>
      )}
    </>
  );
}
