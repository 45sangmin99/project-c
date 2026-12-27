'use client';

import {
  type CreateProctoringSession,
  FILE_RETENTION_DAYS,
  RECORD_RETENTION_DAYS,
} from '@project-c/contracts';
import {
  IconCheck,
  IconCpu,
  IconDesk,
  IconEye,
  IconFilePlus,
  IconId,
  IconLock,
  IconMessages,
  IconVideo,
} from '@tabler/icons-react';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { joinClassNames } from '@/lib/class-names';
import type { ProblemDetails } from '../problems/problem';
import { CameraPreview } from '../proctoring/camera-preview';
import { ConnectButton } from '../proctoring/connect-button';
import {
  hasFinishedDesk,
  hasFinishedPlacement,
} from '../proctoring/desk/preparation-progress';
import { FacePhoto } from '../proctoring/identity/face-photo';
import {
  HIDDEN_ON_ALL,
  HIDDEN_ON_DRIVER,
} from '../proctoring/identity/id-card-layout';
import { useOwnPhotos } from '../proctoring/identity/use-own-photos';
import {
  findBrowserIssue,
  hasSecondMonitor,
} from '../proctoring/media-connection';
import { RequestError } from '../proctoring/proctoring-api';
import {
  hasPreparation,
  isPreparedFor,
  leavePreparation,
  prepareProctoring,
  startProctoring,
  useProctoring,
} from '../proctoring/proctoring-session';
import { Button } from '../ui/button';
import { Icon } from '../ui/icon';
import { BackLink } from '../ui/layout';
import { ConsentPanel } from './consent-panel';
import { DeskStatus } from './desk-status';
import { IdCardStatus } from './id-card-status';
import { PhoneStep } from './phone-step';
import { PlacementStatus } from './placement-status';

const SAMPLE_WORKSPACE_DELAY_MS = 1200;

const RECORDED = [
  { icon: IconMessages, text: '고객과 나눈 대화' },
  { icon: IconCpu, text: 'AI 도구에 보낸 지시와 답변, 도구가 실행한 명령' },
  { icon: IconFilePlus, text: '파일을 만들고 고친 내용' },
];

interface AttemptPreparationProps {
  readonly problem: ProblemDetails;
  /** 이 서버에서 감독 기능을 쓸 수 있는지 */
  readonly canProctor: boolean;
  /** 기업의 초대로 들어왔을 때만 넣는다. 초대 화면에서 이미 기록에 동의했다. */
  readonly invite?: {
    readonly token: string;
    readonly examName: string;
    readonly isProctored: boolean;
  };
}

/** 앞의 단계를 모두 마쳐야 시작할 수 있다. */
export function AttemptPreparation({
  problem,
  canProctor,
  invite,
}: AttemptPreparationProps) {
  const router = useRouter();
  const { isLoaded, active, streams, phone, ...proctoring } = useProctoring();
  const [hasConsented, setHasConsented] = useState(invite !== undefined);
  const [isProctored, setIsProctored] = useState(
    canProctor && invite?.isProctored === true,
  );
  const [isFaceSkipped, setIsFaceSkipped] = useState(false);
  const [isPhoneSkipped, setIsPhoneSkipped] = useState(false);
  const [isIdCardSkipped, setIsIdCardSkipped] = useState(false);
  const [isDeskSkipped, setIsDeskSkipped] = useState(false);
  const [isPlacementSkipped, setIsPlacementSkipped] = useState(false);
  const [hasPrepareFailed, setHasPrepareFailed] = useState(false);
  const [isWorkspaceReady, setIsWorkspaceReady] = useState(false);
  const [isStarting, setIsStarting] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);
  const problemHref = `/problems/${problem.id}`;
  const paths = problem.materials.map(({ path }) => path).join(', ');

  const mode = invite ? 'exam' : 'practice';
  const problemId = problem.id;
  const inviteToken = invite?.token ?? null;
  const input: CreateProctoringSession = { mode, problemId, inviteToken };
  const prepared =
    proctoring.prepared && isPreparedFor(proctoring.prepared, input)
      ? proctoring.prepared
      : null;
  /** 푸는 중에 뒤로 가기로 돌아왔으면 새로 만들지 않고 이어 간다. */
  const isInProgress = active?.mode === mode && active.problemId === problemId;
  const photos = useOwnPhotos(prepared?.id);
  const hasFace = photos.ids.face !== undefined;
  const hasIdCard = photos.ids['id-card'] !== undefined;
  const isWaitingIdCard = !hasIdCard && !isIdCardSkipped && !isInProgress;
  const shouldPrepare =
    isLoaded &&
    isProctored &&
    hasConsented &&
    !prepared &&
    !isInProgress &&
    !isStarting &&
    !hasPrepareFailed;

  // 연습에서 감독을 켠 뒤에 새로고침했으면 켠 채로 이어 간다.
  useEffect(() => {
    if (
      isLoaded &&
      canProctor &&
      mode === 'practice' &&
      hasPreparation({ mode, problemId, inviteToken })
    ) {
      setIsProctored(true);
    }
  }, [isLoaded, canProctor, mode, problemId, inviteToken]);

  useEffect(() => {
    if (shouldPrepare) {
      prepareProctoring({ mode, problemId, inviteToken }).catch(
        (error: unknown) => {
          reportError(error);
          setHasPrepareFailed(true);
        },
      );
    }
  }, [shouldPrepare, mode, problemId, inviteToken]);

  // 작업 공간 API가 생기면 준비 상태를 서버에서 받는다.
  useEffect(() => {
    if (!hasConsented) {
      return;
    }
    const timer = setTimeout(
      () => setIsWorkspaceReady(true),
      SAMPLE_WORKSPACE_DELAY_MS,
    );
    return () => clearTimeout(timer);
  }, [hasConsented]);

  async function start(): Promise<void> {
    if (isProctored && !isInProgress) {
      // 준비를 마친 뒤에 모니터를 연결했을 수 있어 시작하기 직전에 다시 확인한다.
      if (invite && hasSecondMonitor()) {
        setStartError('모니터가 두 대 이상입니다. 한 대만 남기고 눌러 주세요.');
        return;
      }
      setIsStarting(true);
      setStartError(null);
      try {
        await startProctoring(input);
      } catch (error) {
        reportError(error);
        setIsStarting(false);
        setStartError(
          error instanceof RequestError && error.status === 409
            ? '휴대폰이 촬영하고 있지 않거나 얼굴 사진, 신분증, 책상 정리, 배치 가운데 마치지 않은 것이 있습니다. 휴대폰 화면에 나온 대로 한 다음 다시 눌러 주세요.'
            : '감독을 시작하지 못했습니다. 네트워크를 확인하고 다시 눌러 주세요.',
        );
        return;
      }
    }
    router.push(
      `${problemHref}/solve${invite ? `?mode=exam&invite=${invite.token}` : ''}`,
    );
  }

  const steps: PreparationStep[] = [
    {
      title: '기록 안내',
      isDone: hasConsented,
      content: hasConsented ? (
        <StepNote>응시 기록에 동의했어요.</StepNote>
      ) : (
        <div className="mt-4">
          <ConsentPanel
            action={() => setHasConsented(true)}
            onCancel={() => router.push(problemHref)}
          />
        </div>
      ),
    },
    ...(isProctored
      ? [
          {
            title: '화면 공유',
            isDone: streams.screen !== null,
            content: <ScreenStep isConnected={streams.screen !== null} />,
          },
          {
            title: '웹캠과 마이크',
            isDone:
              streams.camera !== null &&
              (hasFace || isFaceSkipped || isInProgress),
            content: (
              <CameraStep stream={streams.camera}>
                {streams.camera &&
                  !isInProgress &&
                  (isFaceSkipped ? (
                    <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
                      <p className="text-chat">얼굴 사진 없이 연습합니다.</p>
                      <Button
                        size="small"
                        onClick={() => setIsFaceSkipped(false)}
                      >
                        얼굴 사진 찍기
                      </Button>
                    </div>
                  ) : (
                    <FacePhoto
                      stream={streams.camera}
                      sessionId={prepared?.id}
                      photoId={photos.ids.face}
                      onUploaded={photos.refresh}
                      onSkip={invite ? undefined : () => setIsFaceSkipped(true)}
                      hasPrepareFailed={hasPrepareFailed}
                      onRetryPrepare={() => setHasPrepareFailed(false)}
                    />
                  ))}
              </CameraStep>
            ),
          },
          {
            title: '휴대폰 연결',
            // 신분증을 찍는 동안에는 휴대폰이 촬영 중이 아니라고 알린다. 다음 단계의 안내를 보여 준다.
            isDone:
              phone === 'active' ||
              isPhoneSkipped ||
              (phone === 'camera-off' && isWaitingIdCard),
            content: (
              <PhoneStep
                sessionId={prepared?.id ?? active?.id}
                status={phone}
                idCard={
                  hasIdCard
                    ? 'uploaded'
                    : isIdCardSkipped
                      ? 'skipped'
                      : 'waiting'
                }
                canSkip={!invite && !isInProgress}
                isSkipped={isPhoneSkipped}
                onSkipChange={setIsPhoneSkipped}
                hasPrepareFailed={hasPrepareFailed}
                onRetryPrepare={() => setHasPrepareFailed(false)}
              />
            ),
          },
          // 이미 시작했으면 다시 찍을 수 없다.
          ...(isInProgress
            ? []
            : [
                {
                  title: '신분증',
                  isDone: hasIdCard || isIdCardSkipped || isPhoneSkipped,
                  content: (
                    <IdCardStatus
                      isUploaded={hasIdCard}
                      hasPhone={!isPhoneSkipped}
                      canSkip={!invite}
                      isSkipped={isIdCardSkipped}
                      onSkipChange={setIsIdCardSkipped}
                    />
                  ),
                },
                {
                  title: '책상 정리',
                  isDone:
                    hasFinishedDesk(photos.found) ||
                    isDeskSkipped ||
                    isPhoneSkipped,
                  content: (
                    <DeskStatus
                      found={photos.found}
                      hasPhone={!isPhoneSkipped}
                      canSkip={!invite}
                      isSkipped={isDeskSkipped}
                      onSkipChange={setIsDeskSkipped}
                    />
                  ),
                },
                {
                  title: '휴대폰 배치',
                  isDone:
                    hasFinishedPlacement(photos.found) ||
                    isPlacementSkipped ||
                    isPhoneSkipped,
                  content: (
                    <PlacementStatus
                      sessionId={prepared?.id}
                      found={photos.found}
                      onChanged={photos.refresh}
                      hasPhone={!isPhoneSkipped}
                      canSkip={!invite}
                      isSkipped={isPlacementSkipped}
                      onSkipChange={setIsPlacementSkipped}
                    />
                  ),
                },
              ]),
        ]
      : []),
    {
      title: '작업 공간',
      isDone: isWorkspaceReady,
      content: (
        <StepNote>
          <span role="status">
            {describeWorkspace(hasConsented, isWorkspaceReady, paths)}
          </span>
        </StepNote>
      ),
    },
  ];
  const currentIndex = steps.findIndex(({ isDone }) => !isDone);
  const isReady = currentIndex === -1;

  return (
    <main className="grid grid-cols-[minmax(0,calc(50%+220px))_minmax(0,1fr)] max-lg:grid-cols-1">
      <div className="ms-auto w-full max-w-[860px] ps-10 pe-16 pt-[34px] pb-14 max-lg:max-w-none max-lg:px-[22px] max-lg:pt-8 max-lg:pb-9 max-md:px-[18px]">
        <BackLink href={invite ? `/invite/${invite.token}` : problemHref}>
          {invite?.examName ?? problem.title}
        </BackLink>
        <h1 className="title-page mt-3.5">응시 준비</h1>
        <p className="mt-[5px] mb-5">
          준비가 끝나면 시작하기를 누릅니다. 제한 시간은 아직 흐르지 않습니다.
        </p>
        <ol className="divide-y divide-line border-t border-ink">
          {steps.map(({ title, isDone, content }, index) => (
            <Step
              key={title}
              number={index + 1}
              title={title}
              state={
                isDone ? 'done' : index === currentIndex ? 'current' : 'waiting'
              }
            >
              {isDone || index === currentIndex ? content : null}
            </Step>
          ))}
          <Step
            number={steps.length + 1}
            title="응시 시작"
            state={isReady ? 'current' : 'waiting'}
            action={
              <Button
                className="self-start"
                variant={isReady ? 'primary' : 'secondary'}
                disabled={!isReady || isStarting}
                onClick={() => {
                  start().catch(reportError);
                }}
              >
                시작하기
              </Button>
            }
          >
            <StepNote>
              {isReady
                ? `시작하기를 누르면 ${problem.timeLimitMinutes}분이 흐르기 시작합니다.`
                : '앞의 단계를 마치면 시작할 수 있습니다.'}
            </StepNote>
            <p role="alert" className="text-chat mt-2 text-red empty:hidden">
              {startError}
            </p>
          </Step>
        </ol>
        {canProctor && !invite && hasConsented && (
          <PracticeProctoring
            isOn={isProctored}
            onChange={(isOn) => {
              setIsProctored(isOn);
              setIsFaceSkipped(false);
              setIsPhoneSkipped(false);
              setIsIdCardSkipped(false);
              setIsDeskSkipped(false);
              setIsPlacementSkipped(false);
              if (!isOn) {
                leavePreparation();
              }
            }}
          />
        )}
      </div>
      <aside
        aria-label="시간과 기록 안내"
        className="border-s border-line bg-soft ps-14 pe-10 pt-[46px] pb-14 max-lg:border-s-0 max-lg:border-t max-lg:px-[22px] max-lg:py-8 max-md:px-[18px]"
      >
        <div className="max-w-[323px] divide-y divide-divider *:py-7 *:first:pt-0 max-lg:max-w-none">
          <section>
            <h2 className="title-sub">제한 시간</h2>
            <p className="mt-1 text-[3.75rem] leading-[1.15] font-[740] tracking-[-0.045em] text-ink tabular-nums">
              {problem.timeLimitMinutes}:00
            </p>
            <p className="mt-2 leading-[1.7]">
              <strong className="font-semibold text-ink">
                아직 흐르지 않습니다.
              </strong>{' '}
              준비에 걸린 시간은 빼고, 시작하기를 누른 때부터 잽니다.
            </p>
          </section>
          {/* 동의하기 전에는 같은 내용이 기록 안내에 있다. */}
          {hasConsented && (
            <>
              <section>
                <h2 className="title-sub">기록하는 것</h2>
                <ul className="text-cell mt-3 grid gap-2.5">
                  {RECORDED.map(({ icon, text }) => (
                    <li key={text} className="flex gap-[11px]">
                      <Icon icon={icon} className="mt-0.5" />
                      {text}
                    </li>
                  ))}
                  {isProctored && (
                    <li className="flex gap-[11px]">
                      <Icon icon={IconVideo} className="mt-0.5" />
                      전체 화면, 웹캠, 마이크, 휴대폰으로 찍은 옆모습을 녹화한
                      영상. 시작하기를 누른 때부터 제출 후 질문이 끝날 때까지
                      녹화합니다. 휴대폰은 끝난 것을 몇 초 늦게 알아 최대 10초
                      더 녹화할 수 있습니다
                    </li>
                  )}
                  {isProctored && (
                    <li className="flex gap-[11px]">
                      <Icon icon={IconEye} className="mt-0.5" />
                      자동으로 확인한 창을 벗어난 시각, 모니터가 추가된 시각,
                      웹캠에 나온 얼굴 수, 웹캠의 얼굴이 시작 전 얼굴 사진과
                      비슷한 정도(약 10초마다). 비교는 이 컴퓨터에서 하고,
                      비교하려고 만든 얼굴의 특징은 저장하거나 보내지 않습니다.
                      표시만 하고 점수에 넣지 않습니다.{' '}
                      {invite
                        ? '판단은 담당자가 합니다'
                        : '기업 시험에서는 담당자가 판단하고, 연습에서는 나만 봅니다'}
                    </li>
                  )}
                  {isProctored && (
                    <li className="flex gap-[11px]">
                      <Icon icon={IconId} className="mt-0.5" />
                      시작하기 전에 찍은 얼굴 사진 두 장과 신분증 사진. 신분증은{' '}
                      {HIDDEN_ON_ALL.join(', ')}을 휴대폰에서 검게 칠한 다음에
                      올립니다. 운전면허증은 {HIDDEN_ON_DRIVER.join(', ')}도
                      칠합니다. 가리기 전의 사진은 휴대폰 밖으로 나가지
                      않습니다. 휴대폰에서 두 얼굴이 얼마나 비슷한지 자동으로
                      비교한 값도 남깁니다. 비교하려고 만든 얼굴의 특징은
                      저장하거나 휴대폰 밖으로 보내지 않습니다
                    </li>
                  )}
                  {isProctored && (
                    <li className="flex gap-[11px]">
                      <Icon icon={IconDesk} className="mt-0.5" />
                      시작하기 전에 휴대폰으로 찍은 책상과 주변의 10초 영상,
                      책상 사진, 휴대폰을 세운 자리에서 찍은 사진. 치울 물건이
                      있는지, 모니터와 상반신이 보이는지 휴대폰에서 자동으로
                      찾아 보고, 치웠다고 확인한 내용과 모니터, 상반신, 손이
                      모두 보인다고 확인한 답을 함께 남깁니다
                    </li>
                  )}
                </ul>
              </section>
              <section>
                <h2 className="title-sub">저장하지 않는 것</h2>
                <p className="text-cell mt-3 flex gap-[11px]">
                  <Icon icon={IconLock} className="mt-0.5" />
                  AI 도구의 로그인 정보. 작업 공간의 메모리에만 두고 디스크나
                  서버에 남기지 않습니다.
                </p>
              </section>
            </>
          )}
          <section>
            <h2 className="title-sub">확인할 수 없는 것</h2>
            <p className="text-chat mt-2">
              다른 기기에서 AI를 쓴 것은 확인할 수 없습니다. 리포트에도 그렇게
              적습니다.
            </p>
          </section>
        </div>
      </aside>
    </main>
  );
}

function describeWorkspace(
  hasConsented: boolean,
  isWorkspaceReady: boolean,
  paths: string,
): string {
  if (!hasConsented) {
    return '동의하면 작업 공간을 준비합니다.';
  }
  return isWorkspaceReady
    ? `작업 공간을 준비하고 받은 자료(${paths})를 넣어 두었어요.`
    : '작업 공간을 준비하고 있어요.';
}

interface ScreenStepProps {
  readonly isConnected: boolean;
}

function ScreenStep({ isConnected }: ScreenStepProps) {
  if (isConnected) {
    return <StepNote>전체 화면을 공유하고 있어요.</StepNote>;
  }
  return (
    <>
      <p className="mt-[5px] mb-5 leading-[1.7]">
        버튼을 누르고 ‘전체 화면’을 고른 뒤 공유해 주세요. 알림처럼 보이면 안
        되는 것은 미리 꺼 두세요. 모니터는 한 대만 연결해 주세요.
      </p>
      <BrowserCheck>
        <ConnectButton channel="screen">전체 화면 공유하기</ConnectButton>
      </BrowserCheck>
    </>
  );
}

interface CameraStepProps {
  readonly stream: MediaStream | null;
  /** 연결한 다음에 보여 준다. */
  readonly children: ReactNode;
}

function CameraStep({ stream, children }: CameraStepProps) {
  if (stream) {
    return (
      <>
        <StepNote>
          얼굴 전체가 밝게 나오는지, 말할 때 마이크 막대가 움직이는지 확인해
          주세요.
        </StepNote>
        <CameraPreview stream={stream} />
        {children}
      </>
    );
  }
  return (
    <>
      <p className="mt-[5px] mb-5 leading-[1.7]">
        얼굴이 화면 가운데에 나오게 앉아 주세요. 아직 녹화하지 않습니다.
      </p>
      <BrowserCheck>
        <ConnectButton channel="camera">웹캠과 마이크 연결하기</ConnectButton>
      </BrowserCheck>
    </>
  );
}

interface BrowserCheckProps {
  readonly children: ReactNode;
}

/** 녹화할 수 없는 브라우저에서는 버튼 대신 할 일을 알려 준다. */
function BrowserCheck({ children }: BrowserCheckProps) {
  const [issue, setIssue] = useState<string | null>(null);
  useEffect(() => setIssue(findBrowserIssue()), []);
  return issue ? <p className="text-red">{issue}</p> : children;
}

interface PracticeProctoringProps {
  readonly isOn: boolean;
  readonly onChange: (isOn: boolean) => void;
}

/** 연습에서는 고른 사람만 감독을 켠다. */
function PracticeProctoring({ isOn, onChange }: PracticeProctoringProps) {
  return (
    <section
      aria-labelledby="practice-proctoring"
      className="mt-9 flex flex-wrap items-start justify-between gap-x-8 gap-y-4 rounded-panel bg-soft px-6 py-5"
    >
      <div className="max-w-[500px]">
        <h2 id="practice-proctoring" className="title-sub">
          기업 시험처럼 감독을 켜고 연습하기
        </h2>
        <p className="text-chat mt-1">
          전체 화면, 웹캠, 마이크와 휴대폰으로 찍은 옆모습을 녹화하고, 시작하기
          전에 얼굴, 가린 신분증, 책상과 주변을 찍습니다. 창을 벗어난 시각,
          모니터가 추가된 시각, 웹캠에 나온 얼굴 수도 자동으로 확인합니다. 얼굴
          사진은 휴대폰에서 신분증과, 연습 중에는 이 컴퓨터에서 웹캠의 얼굴과
          얼마나 비슷한지 비교합니다. 표시만 하고 점수에 넣지 않습니다. 얼굴
          사진, 휴대폰, 신분증, 책상과 배치 확인은 건너뛸 수 있습니다. 영상은
          연습을 마친 뒤 나만 다시 볼 수 있습니다. 시작하기 전에 찍은 사진과
          영상은 다시 보여 주지 않습니다. 시작한 때부터 {FILE_RETENTION_DAYS}
          일이 지나면 영상과 사진을 폐기하고, {RECORD_RETENTION_DAYS}일이 지나면
          그 밖의 기록도 삭제합니다. 연습을 마친 뒤 직접 바로 모두 지울 수도
          있습니다.
        </p>
      </div>
      <Button onClick={() => onChange(!isOn)}>
        {isOn ? '감독 끄기' : '녹화에 동의하고 켜기'}
      </Button>
    </section>
  );
}

type StepState = 'done' | 'current' | 'waiting';

interface PreparationStep {
  readonly title: string;
  readonly isDone: boolean;
  /** 아직 차례가 아니면 보여 주지 않는다. */
  readonly content: ReactNode;
}

interface StepProps {
  readonly number: number;
  readonly title: string;
  readonly state: StepState;
  readonly action?: ReactNode;
  readonly children: ReactNode;
}

/** 지금 할 단계만 크게 펼친다. */
function Step({ number, title, state, action, children }: StepProps) {
  const isCurrent = state === 'current';
  const hasAside = state === 'done' || action !== undefined;
  return (
    <li
      aria-current={isCurrent ? 'step' : undefined}
      className={joinClassNames(
        'grid grid-cols-[28px_minmax(0,1fr)_auto] gap-x-[18px] max-md:gap-x-[13px]',
        isCurrent ? 'pt-[30px] pb-[34px]' : 'py-[19px]',
      )}
    >
      <span
        aria-hidden="true"
        className={joinClassNames(
          'grid size-7 place-items-center rounded-control text-[0.875rem] font-bold',
          state === 'done' && 'bg-(--done-bg) text-pass-ink',
          isCurrent && 'bg-blue-hover text-on-fill',
          state === 'waiting' && 'bg-soft',
        )}
      >
        {state === 'done' ? <Icon icon={IconCheck} size={16} /> : number}
      </span>
      <div className={joinClassNames('min-w-0', !hasAside && 'col-span-2')}>
        <h2 className={isCurrent ? 'title-list' : 'title-sub'}>{title}</h2>
        {children}
      </div>
      {state === 'done' ? (
        <span className="text-cell font-medium text-pass-ink">완료</span>
      ) : (
        action
      )}
    </li>
  );
}

interface StepNoteProps {
  readonly children: ReactNode;
}

function StepNote({ children }: StepNoteProps) {
  return <p className="text-chat mt-[3px]">{children}</p>;
}
