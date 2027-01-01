'use client';

import {
  type ComputerChannel,
  type CreateProctoringSession,
  workspaceConsentStatus,
} from '@project-c/contracts';
import { useRouter } from 'next/navigation';
import { Fragment, useEffect, useState, type ReactNode } from 'react';
import { joinClassNames } from '@/lib/class-names';
import type { GuideInfo } from '../problems/practice-exams';
import { PracticeGuide } from '../solver/practice/practice-guide';
import type { ProblemDetails } from '../problems/problem';
import { CameraPreview } from '../proctoring/camera-preview';
import { ConnectButton } from '../proctoring/connect-button';
import {
  hasClearedDesk,
  hasFinishedDesk,
  hasFinishedPlacement,
  hasFinishedSurroundings,
} from '../proctoring/desk/preparation-progress';
import { FacePhoto } from '../proctoring/identity/face-photo';
import { createPhotoUrl, uploadPhoto } from '../proctoring/identity/photo-api';
import { useOwnPhotos } from '../proctoring/identity/use-own-photos';
import { enterFullscreen, leaveFullscreen } from '../proctoring/fullscreen';
import {
  findBrowserIssue,
  hasSecondMonitor,
} from '../proctoring/media-connection';
import { RequestError } from '../proctoring/proctoring-api';
import {
  cancelPhone,
  hasPreparation,
  isPreparedFor,
  keepPracticeFace,
  leavePreparation,
  prepareProctoring,
  startPractice,
  startProctoring,
  useProctoring,
} from '../proctoring/proctoring-session';
import { api } from '../solver/practice/api';
import { preparedSolveHref } from '../solver/practice/practice-surface';
import { shouldPrepareEarly } from '../solver/practice/early-workspace';
import { useEarlyWorkspace } from '../solver/practice/use-early-workspace';
import { WorkspaceConsentForm } from '../solver/practice/workspace-consent-form';
import { Button } from '../ui/button';
import { BackLink } from '../ui/layout';
import { ConsentPanel } from './consent-panel';
import { DeskStatus } from './desk-status';
import { IdCardStatus } from './id-card-status';
import { PhoneStep } from './phone-step';
import { PlacementStatus } from './placement-status';
import {
  PracticeProctoring,
  type ProctoringScope,
} from './practice-proctoring';
import { RecordNotes } from './record-notes';
import { StepList, type StepListItem } from './step-list';
import styles from './attempt-preparation.module.css';

const START_TITLE = '응시 시작';
/** 화면 공유는 누른 직후에만 물을 수 있어 먼저 연결한다. */
const CHANNELS: readonly ComputerChannel[] = ['screen', 'camera'];

interface AttemptPreparationProps {
  readonly problem: Pick<ProblemDetails, 'id' | 'title' | 'timeLimitMinutes'>;
  readonly solveHref: string;
  /** 이 서버에서 감독 기능을 쓸 수 있는지 */
  readonly canProctor: boolean;
  /** 가상 환경에서 풀 때만 넣는다. 준비하는 동안 미리 만들고, 제한 시간은 그 화면이 잰다. */
  readonly workspace?: {
    readonly versionId: string | undefined;
    /** 풀던 응시를 이어 가면 미리 만들지 않는다. */
    readonly attemptId?: string;
  };
  /** 연습에서 감독을 켠 채로 여는지 */
  readonly startsProctored?: boolean;
  readonly guide?: GuideInfo;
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
  solveHref,
  canProctor,
  workspace,
  startsProctored = false,
  guide,
  invite,
}: AttemptPreparationProps) {
  const router = useRouter();
  const { isLoaded, active, streams, phone, ...proctoring } = useProctoring();
  const hasWorkspace = workspace !== undefined;
  const [hasConsented, setHasConsented] = useState(invite !== undefined);
  /** 가상 환경의 동의는 회원마다 한 번만 받는다. 서버에 물어보는 동안 true다. */
  const [isCheckingConsent, setIsCheckingConsent] = useState(hasWorkspace);
  const [hasOpenedGuide, setHasOpenedGuide] = useState(false);
  const earlyWorkspace = useEarlyWorkspace({
    problemId: problem.id,
    versionId: workspace?.versionId,
    existingId:
      guide && hasConsented && hasOpenedGuide
        ? workspace?.attemptId
        : undefined,
    isEnabled: shouldPrepareEarly({
      hasConsented,
      isResuming: workspace && !!workspace.attemptId,
      hasGuide: !!guide,
      hasOpenedGuide,
    }),
  });
  const [scope, setScope] = useState<ProctoringScope>(
    !canProctor
      ? 'off'
      : invite
        ? invite.isProctored
          ? 'phone'
          : 'off'
        : startsProctored
          ? 'computer'
          : 'off',
  );
  /** 연습에서 찍은 얼굴 사진. 올리지 않고 이 탭에만 둔다. */
  const [practiceFaceUrl, setPracticeFaceUrl] = useState<string>();
  const [isFaceSkipped, setIsFaceSkipped] = useState(false);
  const [isIdCardSkipped, setIsIdCardSkipped] = useState(false);
  const [isDeskSkipped, setIsDeskSkipped] = useState(false);
  const [isPlacementSkipped, setIsPlacementSkipped] = useState(false);
  const [hasPrepareFailed, setHasPrepareFailed] = useState(false);
  const isWorkspaceReady = hasWorkspace || !!solveHref;
  const [showGuide, setShowGuide] = useState(true);
  const [isStarting, setIsStarting] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);
  /** 마친 단계 가운데 바꾸려고 다시 연 것 */
  const [openedTitle, setOpenedTitle] = useState<string>();
  const problemHref = `/problems/${problem.id}`;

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
  const sessionId = prepared?.id;
  const chosenFaceSrc =
    sessionId !== undefined && photos.ids.face !== undefined
      ? createPhotoUrl(sessionId, photos.ids.face)
      : practiceFaceUrl;
  const hasFace = chosenFaceSrc !== undefined;
  const hasIdCard = photos.ids['id-card'] !== undefined;
  const isIdCardDone = hasIdCard || isIdCardSkipped;
  const hasDesk =
    hasFinishedDesk(photos.found) && hasFinishedSurroundings(photos.found);
  const isDeskDone = hasDesk || isDeskSkipped;
  const isPlacementDone =
    hasFinishedPlacement(photos.found) || isPlacementSkipped;
  /**
   * 신분증을 꺼내 두거나 책상을 치우는 동안에는 휴대폰이 촬영 중이 아니라고 알린다. 그때는 연결된 것으로 보고 다음
   * 할 일을 보여 준다.
   */
  const isPhoneReady =
    phone === 'active' ||
    (phone === 'camera-off' &&
      !isInProgress &&
      (!isIdCardDone || !(hasClearedDesk(photos.found) || isDeskSkipped)));
  const isProctored = scope !== 'off';
  const shouldPrepare =
    isLoaded &&
    scope === 'phone' &&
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
      setScope('phone');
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

  useEffect(
    () => () => {
      if (practiceFaceUrl !== undefined) {
        URL.revokeObjectURL(practiceFaceUrl);
      }
    },
    [practiceFaceUrl],
  );

  useEffect(() => {
    if (!hasWorkspace) {
      return;
    }
    const abort = new AbortController();
    api('/consent', workspaceConsentStatus, undefined, undefined, abort.signal)
      .then(({ required }) => setHasConsented(!required))
      // 안내 중 환경을 할당하기 전에 동의 여부가 확인돼야 한다.
      .catch(() => {
        if (!abort.signal.aborted) setHasConsented(!guide);
      })
      .finally(() => !abort.signal.aborted && setIsCheckingConsent(false));
    return () => abort.abort();
  }, [hasWorkspace, guide]);

  function enterWorkspace(): void {
    start().catch((error: unknown) => {
      if (error instanceof DOMException && error.name === 'AbortError') return;
      reportError(error);
      setIsStarting(false);
      setStartError('응시를 시작하지 못했습니다. 다시 시도해 주세요.');
    });
  }

  async function start(): Promise<void> {
    // 준비를 마친 뒤에 모니터를 연결했을 수 있어 시작하기 직전에 다시 확인한다.
    if (isProctored && !isInProgress && invite && hasSecondMonitor()) {
      setStartError('모니터가 두 대 이상입니다. 한 대만 남기고 눌러 주세요.');
      return;
    }
    const progress = earlyWorkspace.progress;
    if (guide && progress.phase !== 'ready') return;
    setIsStarting(true);
    const destination =
      workspace && progress.phase === 'ready'
        ? preparedSolveHref(solveHref, progress.attemptId)
        : solveHref;
    if (
      isProctored &&
      (invite || (workspace && problemId.startsWith('rastra-')))
    ) {
      // 생성 평가는 준비 직후 열리므로 사용자 클릭이 유효한 이 시점에 전체 화면을 요청한다.
      await enterFullscreen();
    }
    if (scope === 'computer' && !isInProgress) {
      await startPractice(problemId);
    }
    if (scope === 'phone' && !isInProgress) {
      setStartError(null);
      try {
        await startProctoring(input);
      } catch (error) {
        reportError(error);
        leaveFullscreen().catch(reportError);
        setIsStarting(false);
        setStartError(
          error instanceof RequestError && error.status === 409
            ? '휴대폰이 촬영하고 있지 않거나 마치지 않은 준비가 있습니다. 휴대폰 화면에 나온 대로 한 다음 다시 눌러 주세요.'
            : '감독을 시작하지 못했습니다. 네트워크를 확인하고 다시 눌러 주세요.',
        );
        return;
      }
    }
    earlyWorkspace.keep();
    router.push(destination);
  }

  async function uploadFace(id: string, image: Blob): Promise<void> {
    await uploadPhoto({
      device: 'computer',
      sessionId: id,
      kind: 'face',
      image,
    });
    await photos.refresh();
  }

  async function keepFace(image: Blob): Promise<void> {
    keepPracticeFace(image);
    setPracticeFaceUrl(URL.createObjectURL(image));
  }

  /** 휴대폰 없이 시작한 연습일 수 있으므로, 연습 중에 돌아왔을 때는 휴대폰을 묻지 않는다. */
  const hasPhoneSteps = scope === 'phone' && (!isInProgress || !!invite);
  const phoneStep = (
    <PhoneStep
      sessionId={prepared?.id ?? active?.id}
      status={phone}
      idCard={hasIdCard ? 'uploaded' : isIdCardSkipped ? 'skipped' : 'waiting'}
      onSkip={
        invite
          ? undefined
          : () => {
              cancelPhone();
              setScope('computer');
            }
      }
      hasPrepareFailed={hasPrepareFailed}
      onRetryPrepare={() => setHasPrepareFailed(false)}
    />
  );

  const steps: PreparationStep[] = [
    {
      title: '기록 안내',
      heading: isCheckingConsent
        ? '응시 정보를 확인하고 있어요'
        : '응시 기록에 동의해 주세요',
      isDone: hasConsented,
      content: hasWorkspace ? (
        !isCheckingConsent && (
          <div className="text-reading mt-5 grid gap-5">
            <WorkspaceConsentForm
              submitLabel="동의하고 계속하기"
              cancelHref={problemHref}
              onAgreed={() => setHasConsented(true)}
            />
          </div>
        )
      ) : (
        <div className="mt-5">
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
            title: '화면과 웹캠',
            heading: streams.camera
              ? streams.screen
                ? '얼굴 사진을 찍어 주세요'
                : '전체 화면을 공유해 주세요'
              : '화면과 웹캠을 연결해 주세요',
            isDone:
              streams.screen !== null &&
              streams.camera !== null &&
              (hasFace || isFaceSkipped || isInProgress),
            note: isFaceSkipped && !hasFace ? '얼굴 사진 건너뜀' : undefined,
            canReopen: true,
            content: !(streams.screen && streams.camera) ? (
              <ConnectStep streams={streams} />
            ) : isInProgress ? (
              <CameraPreview stream={streams.camera} />
            ) : isFaceSkipped ? (
              <>
                <CameraPreview stream={streams.camera} />
                <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
                  <p className="text-chat">얼굴 사진 없이 연습합니다.</p>
                  <Button size="small" onClick={() => setIsFaceSkipped(false)}>
                    얼굴 사진 찍기
                  </Button>
                </div>
              </>
            ) : (
              <FacePhoto
                stream={streams.camera}
                chosenSrc={chosenFaceSrc}
                onChoose={
                  !invite
                    ? keepFace
                    : sessionId === undefined
                      ? undefined
                      : (image) => uploadFace(sessionId, image)
                }
                onSkip={invite ? undefined : () => setIsFaceSkipped(true)}
                hasPrepareFailed={hasPrepareFailed}
                onRetryPrepare={() => setHasPrepareFailed(false)}
              />
            ),
          },
        ]
      : []),
    ...(hasPhoneSteps
      ? [
          {
            title: isInProgress ? '휴대폰' : '휴대폰과 신분증',
            heading: isPhoneReady
              ? '휴대폰으로 신분증을 찍어 주세요'
              : '휴대폰을 연결해 주세요',
            isDone: isPhoneReady && (isIdCardDone || isInProgress),
            note: isIdCardSkipped && !hasIdCard ? '신분증 건너뜀' : undefined,
            canReopen: true,
            content: (
              <>
                {(!isPhoneReady || isIdCardDone || isInProgress) && phoneStep}
                {isPhoneReady && !isInProgress && (
                  <IdCardStatus
                    sessionId={sessionId}
                    isUploaded={hasIdCard}
                    isPractice={!invite}
                    isSkipped={isIdCardSkipped}
                    onSkipChange={setIsIdCardSkipped}
                  />
                )}
              </>
            ),
          },
        ]
      : []),
    // 이미 시작했으면 다시 찍을 수 없다.
    ...(hasPhoneSteps && !isInProgress
      ? [
          {
            title: '책상과 배치',
            heading: isDeskDone
              ? '옆모습이 나오게 휴대폰을 세워 주세요'
              : '책상을 치우고 주변까지 찍어 주세요',
            isDone: isDeskDone && isPlacementDone,
            note: describeSkipped(
              isDeskSkipped && !hasFinishedDesk(photos.found),
              isPlacementSkipped && !hasFinishedPlacement(photos.found),
            ),
            canReopen: true,
            content: (
              <>
                {(!isDeskDone || isPlacementDone) && (
                  <DeskStatus
                    found={photos.found}
                    isDone={hasDesk}
                    isPractice={!invite}
                    isSkipped={isDeskSkipped}
                    onSkipChange={setIsDeskSkipped}
                  />
                )}
                {isDeskDone && (
                  <PlacementStatus
                    sessionId={sessionId}
                    found={photos.found}
                    onChanged={photos.refresh}
                    isPractice={!invite}
                    isSkipped={isPlacementSkipped}
                    onSkipChange={setIsPlacementSkipped}
                  />
                )}
              </>
            ),
          },
        ]
      : []),
    {
      title: guide ? '과제 안내' : START_TITLE,
      heading: isWorkspaceReady
        ? '준비를 마쳤습니다'
        : '작업 공간을 준비하고 있어요',
      isDone: false,
      content: (
        <>
          <StepText>
            {guide
              ? '과제와 평가 기준을 확인한 뒤 응시를 시작합니다.'
              : hasWorkspace
                ? '시작하기를 누르면 작업 공간이 열립니다. 제한 시간은 작업 공간에서 문제를 시작한 때부터 흐릅니다.'
                : problem.timeLimitMinutes === null
                  ? '시작하기를 누르면 풀이 화면이 열립니다.'
                  : `시작하기를 누르면 ${problem.timeLimitMinutes}분이 흐르기 시작합니다.`}
            {invite &&
              isProctored &&
              ' 끝날 때까지 전체 화면에서, 웹캠에 얼굴이 보이게 풀어 주세요. 벗어나면 화면을 가립니다.'}
          </StepText>
          <Button
            variant="primary"
            size="large"
            className="min-w-40"
            disabled={!isWorkspaceReady || isStarting}
            onClick={guide ? () => setShowGuide(true) : enterWorkspace}
          >
            {guide ? '과제 안내 보기' : '시작하기'}
          </Button>
          <p role="alert" className="text-chat mt-3 text-red empty:hidden">
            {startError}
          </p>
        </>
      ),
    },
  ];
  const currentIndex = steps.findIndex(({ isDone }) => !isDone);
  const current = steps[currentIndex];
  const opened = steps.find(
    ({ title, isDone }) => isDone && title === openedTitle,
  );
  const shown = opened ?? current;
  const isOpenedUndone = openedTitle !== undefined && !opened;

  // 다시 찍기로 해서 할 일이 되었으면, 마친 다음에 그 단계에 머무르지 않고 이어 간다.
  useEffect(() => {
    if (isOpenedUndone) {
      setOpenedTitle(undefined);
    }
  }, [isOpenedUndone]);

  // 동의와 모드별 준비를 마치면 바로 안내를 연다. 뒤로 가도 할당을 반복하지 않는다.
  const showingGuide =
    !!guide && showGuide && !opened && currentIndex === steps.length - 1;
  useEffect(() => {
    if (showingGuide) setHasOpenedGuide(true);
  }, [showingGuide]);

  if (guide && showingGuide) {
    return (
      <PracticeGuide
        info={guide}
        onDismiss={() => setShowGuide(false)}
        prepared={{
          exam: startsProctored,
          workspace: earlyWorkspace.progress,
          retry: earlyWorkspace.retry,
          onStart: enterWorkspace,
          starting: isStarting,
          error: startError,
        }}
      />
    );
  }

  return (
    <main
      className={joinClassNames(
        'grid grid-cols-[minmax(0,calc(50%+var(--side)-var(--space-64)))_minmax(0,1fr)] max-lg:grid-cols-1',
        !invite && 'personal-page',
        !invite && styles.practice,
      )}
    >
      <div className="ms-auto w-full max-w-[calc(var(--container-result)-var(--space-80))] ps-10 pe-16 pt-8 pb-14 max-lg:max-w-none max-lg:px-page-margin max-lg:pb-9">
        <BackLink href={invite ? `/invite/${invite.token}` : problemHref}>
          {invite?.examName ?? problem.title}
        </BackLink>
        <div className="mt-8 flex flex-wrap items-baseline gap-x-2.5">
          <h1 className="title-sub">응시 준비</h1>
          <p
            className={joinClassNames(
              'text-cell text-muted tabular-nums',
              !invite && styles.progress,
            )}
          >
            {steps.length}단계 중 {currentIndex + 1}단계
          </p>
        </div>
        {/* 휴대폰에서 마쳐도 단계가 바뀐다. 화면 읽기 프로그램이 새 할 일을 읽는다. */}
        <p role="status" className="sr-only">
          {current.heading}
        </p>
        <section aria-labelledby="step-heading">
          <h2 id="step-heading" className="mt-2 title-page text-ink">
            {opened ? opened.title : current.heading}
          </h2>
          {/* 단계가 바뀌면 앞 단계의 안내나 오류가 남지 않게 새로 만든다. */}
          <Fragment key={shown.title}>{shown.content}</Fragment>
          {opened && (
            <Button className="mt-8" onClick={() => setOpenedTitle(undefined)}>
              지금 할 일로 돌아가기
            </Button>
          )}
        </section>
        {canProctor && !invite && hasConsented && !isInProgress && (
          <PracticeProctoring
            scope={scope}
            onChange={(next) => {
              setScope(next);
              setIsIdCardSkipped(false);
              setIsDeskSkipped(false);
              setIsPlacementSkipped(false);
              if (next === 'off') {
                setIsFaceSkipped(false);
                setPracticeFaceUrl(undefined);
                leavePreparation();
              }
            }}
          />
        )}
      </div>
      <aside
        aria-label="준비 순서와 기록 안내"
        className="border-s border-line bg-soft ps-14 pe-10 pt-12 pb-14 max-lg:border-s-0 max-lg:border-t max-lg:px-page-margin max-lg:py-8"
      >
        <div className="max-w-[calc(var(--side)+var(--space-40))] divide-y divide-divider *:py-6 *:first:pt-0 max-lg:max-w-none">
          <section>
            <h2 className="title-sub">준비 순서</h2>
            <StepList
              steps={steps}
              currentTitle={current.title}
              openedTitle={opened?.title}
              onOpen={setOpenedTitle}
            />
          </section>
          {earlyWorkspace.message !== null && (
            <section>
              <h2 className="title-sub">작업 공간</h2>
              <p role="status" className="text-cell mt-1">
                {earlyWorkspace.message}
              </p>
            </section>
          )}
          {problem.timeLimitMinutes !== null && (
            <section>
              <h2 className="title-sub">
                제한 시간 {problem.timeLimitMinutes}분
              </h2>
              <p className="text-cell mt-1">
                {hasWorkspace
                  ? '작업 공간에서 문제를 시작한 때부터 잽니다.'
                  : '시작하기를 누른 때부터 잽니다.'}
              </p>
            </section>
          )}
          {/* 동의하기 전에는 같은 내용이 기록 안내에 있다. */}
          {hasConsented && (
            <RecordNotes
              proctoring={!isProctored ? 'off' : invite ? 'exam' : 'practice'}
            />
          )}
        </div>
      </aside>
    </main>
  );
}

interface PreparationStep extends StepListItem {
  /** 지금 할 일. 순서에는 짧은 title을 쓴다. */
  readonly heading: string;
  readonly content: ReactNode;
}

function describeSkipped(
  isDeskSkipped: boolean,
  isPlacementSkipped: boolean,
): string | undefined {
  if (isDeskSkipped && isPlacementSkipped) {
    return '건너뜀';
  }
  if (isDeskSkipped) {
    return '책상 건너뜀';
  }
  return isPlacementSkipped ? '배치 건너뜀' : undefined;
}

interface ConnectStepProps {
  readonly streams: Readonly<Record<ComputerChannel, MediaStream | null>>;
}

/** 한 번 눌러 끊겨 있는 것을 차례로 연결한다. */
function ConnectStep({ streams }: ConnectStepProps) {
  const missing = CHANNELS.filter((channel) => streams[channel] === null);
  return (
    <>
      <StepText>
        {streams.screen
          ? '웹캠과 마이크를 허용해 주세요. 아직 녹화하지 않습니다.'
          : '‘전체 화면’을 골라 공유한 다음 웹캠과 마이크를 허용해 주세요. 알림은 미리 끄고, 모니터는 한 대만 연결해 주세요.'}
      </StepText>
      <BrowserCheck>
        <ConnectButton channels={missing}>
          {missing.length > 1
            ? '화면과 웹캠 연결하기'
            : streams.screen
              ? '웹캠과 마이크 연결하기'
              : '전체 화면 공유하기'}
        </ConnectButton>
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

interface StepTextProps {
  readonly children: ReactNode;
}

function StepText({ children }: StepTextProps) {
  return <p className="mt-2 mb-6 leading-[1.7]">{children}</p>;
}
