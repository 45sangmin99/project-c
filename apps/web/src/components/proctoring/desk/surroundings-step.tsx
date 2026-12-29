'use client';

import { type FoundObject, SURROUNDINGS_SECONDS } from '@project-c/contracts';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Button } from '../../ui/button';
import { acceptPhoto, uploadPhoto } from '../identity/photo-api';
import { CaptureLayout } from '../phone/capture-layout';
import { playCue } from '../phone/cue-sound';
import { CHECKING_NOTE, UPLOAD_NOTE } from '../phone/phone-labels';
import { StepHeading } from '../phone/step-heading';
import { SwitchCameraButton } from '../phone/switch-camera-button';
import { findObjects } from '../vision/phone-vision';
import { dropOwnBody } from '../vision/suspicious-objects';
import { ClearAgain } from './clear-again';
import { recordClip } from './record-clip';
import { StepCamera, useRaisedResolution } from './step-camera';
import {
  type CheckedFrame,
  listFoundInClip,
  pickClutteredFrames,
} from './surroundings-frames';
import { takePhoto } from './take-photo';

/** 앞의 10초는 방을 한 바퀴 돌고, 나머지는 책상 아래와 바닥을 찍는다. */
const ROOM_SECONDS = 10;
/** 모델이 한 장을 보는 데 1초 넘게 걸릴 수 있어 조금 띄엄띄엄 본다. */
const FRAME_INTERVAL_MS = 1250;
const FRAME_SIZE = 1024;
/** 응시자가 직접 그만 찍었다. 다시 찍으라고 알리지 않는다. */
const CANCELLED = 'cancelled';

interface Clip {
  readonly video: Blob;
  readonly foundObjects: readonly FoundObject[] | null;
}

type Progress =
  | { readonly type: 'ready' }
  | { readonly type: 'filming'; readonly leftSeconds: number }
  | { readonly type: 'checking' }
  | {
      readonly type: 'cluttered';
      readonly frames: readonly CheckedFrame[];
      readonly clip: Clip;
    }
  /** 다 찍었지만 올리지 못했다. */
  | { readonly type: 'unsent'; readonly clip: Clip };

interface SurroundingsStepProps {
  readonly sessionId: string;
  /** 연습이면 찍은 것이 이 휴대폰을 떠나지 않는다. */
  readonly isPractice: boolean;
  /** 카메라를 다시 여는 동안에는 null이다. */
  readonly stream: MediaStream | null;
  readonly isCameraLive: boolean;
  readonly cameraControls: ReactNode;
  /** 마치지 않고 넘어갈 수 있을 때만 넣는다. */
  readonly leaveLabel: string | null;
  readonly onLeave: () => void;
  readonly onChanged: () => Promise<void>;
}

/** 방을 둘러보며 찍는다. 찍는 동안 휴대폰이 치울 것을 찾고, 없으면 저절로 올리고 넘어간다. 있으면 다시 찍을지 고르게 한다. */
export function SurroundingsStep({
  sessionId,
  isPractice,
  stream,
  isCameraLive,
  cameraControls,
  leaveLabel,
  onLeave,
  onChanged,
}: SurroundingsStepProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const filmingRef = useRef<AbortController | null>(null);
  const [progress, setProgress] = useState<Progress>({ type: 'ready' });
  const [message, setMessage] = useState<string | null>(null);
  useRaisedResolution(stream);

  // 전화를 받거나 다른 앱으로 넘어가면 검은 화면만 찍히므로 그만둔다.
  useEffect(() => {
    if (!isCameraLive) {
      filmingRef.current?.abort();
    }
  }, [isCameraLive]);
  useEffect(() => () => filmingRef.current?.abort(), []);

  async function film(source: MediaStream): Promise<void> {
    const filming = new AbortController();
    filmingRef.current = filming;
    setMessage(null);
    const startedAt = performance.now();
    const checking: Promise<CheckedFrame | null>[] = [];
    const showLeft = () => {
      const passed = (performance.now() - startedAt) / 1000;
      setProgress({
        type: 'filming',
        leftSeconds: Math.max(1, Math.ceil(SURROUNDINGS_SECONDS - passed)),
      });
    };
    showLeft();
    const clock = setInterval(showLeft, 250);
    const sampler = setInterval(() => {
      const atMs = Math.round(performance.now() - startedAt);
      if (videoRef.current && atMs < SURROUNDINGS_SECONDS * 1000) {
        checking.push(checkFrame(videoRef.current, atMs));
      }
    }, FRAME_INTERVAL_MS);
    // 방을 도는 동안에는 화면을 보기 어렵다. 비출 곳이 바뀔 때와 다 찍었을 때 소리로도 알린다.
    const turn = setTimeout(() => playCue('tick'), ROOM_SECONDS * 1000);
    let video: Blob;
    try {
      video = await recordClip(
        source,
        SURROUNDINGS_SECONDS * 1000,
        filming.signal,
      );
      playCue('done');
    } catch (error) {
      if (!filming.signal.aborted) {
        reportError(error);
      }
      setProgress({ type: 'ready' });
      setMessage(
        filming.signal.reason === CANCELLED
          ? null
          : '영상을 끝까지 찍지 못했습니다. 다시 찍어 주세요.',
      );
      return;
    } finally {
      clearInterval(clock);
      clearInterval(sampler);
      clearTimeout(turn);
      filmingRef.current = null;
    }
    setProgress({ type: 'checking' });
    const frames = (await Promise.all(checking)).filter(
      (frame) => frame !== null,
    );
    const clip = { video, foundObjects: listFoundInClip(frames) };
    const cluttered = pickClutteredFrames(frames);
    if (cluttered.length > 0) {
      setProgress({ type: 'cluttered', frames: cluttered, clip });
    } else {
      await send(clip);
    }
  }

  async function send(clip: Clip): Promise<void> {
    setProgress({ type: 'checking' });
    setMessage(null);
    try {
      const id = await uploadPhoto({
        device: 'phone',
        sessionId,
        kind: 'surroundings',
        image: clip.video,
        foundObjects: clip.foundObjects,
      });
      await acceptPhoto('phone', sessionId, id);
      await onChanged();
    } catch (error) {
      reportError(error);
      setProgress({ type: 'unsent', clip });
      setMessage(
        '다음으로 넘어가지 못했습니다. 네트워크를 확인하고 다시 눌러 주세요.',
      );
    }
  }

  if (progress.type === 'cluttered') {
    return (
      <ClearAgain
        photos={progress.frames.map(({ photo, foundObjects }) => ({
          photo,
          objects: foundObjects ?? [],
        }))}
        step="surroundings"
        isPractice={isPractice}
        buttonLabel="치우고 다시 찍기"
        onRetake={() => setProgress({ type: 'ready' })}
        onSubmit={() => {
          send(progress.clip).catch(reportError);
        }}
      />
    );
  }
  const isFilming = progress.type === 'filming';
  const isChecking = progress.type === 'checking';
  return (
    <CaptureLayout
      guide={
        <>
          <StepHeading step="surroundings">{getTitle(progress)}</StepHeading>
          {!isFilming && (
            <p className="mt-1 leading-[1.7]">
              {SURROUNDINGS_SECONDS}초 동안 방을 한 바퀴 돌고, 책상 아래와
              바닥도 비춰 주세요. {!isPractice && UPLOAD_NOTE}
            </p>
          )}
        </>
      }
      media={
        <StepCamera videoRef={videoRef}>
          {!isFilming && !isChecking && <SwitchCameraButton />}
          {isFilming && (
            <p
              role="timer"
              className="title-page absolute top-3 left-3 flex items-center gap-2 rounded-control bg-ink px-3 py-1.5 text-on-fill tabular-nums"
            >
              <span
                aria-hidden="true"
                className="size-3 rounded-round bg-red"
              />
              {progress.leftSeconds}
            </p>
          )}
        </StepCamera>
      }
      action={
        <>
          <Button
            variant="primary"
            size="large"
            className="w-full"
            disabled={
              isChecking ||
              (progress.type === 'ready' && (stream === null || !isCameraLive))
            }
            onClick={() => {
              if (isFilming) {
                filmingRef.current?.abort(CANCELLED);
              } else if (progress.type === 'unsent') {
                send(progress.clip).catch(reportError);
              } else if (stream) {
                film(stream).catch(reportError);
              }
            }}
          >
            {getButtonLabel(progress)}
          </Button>
          {!isFilming && !isChecking && (
            <div className="mt-2.5 grid gap-2.5 empty:hidden">
              {cameraControls}
              {leaveLabel !== null && (
                <Button size="large" onClick={onLeave}>
                  {leaveLabel}
                </Button>
              )}
            </div>
          )}
        </>
      }
    >
      <p role="alert" className="text-chat mt-3 text-red-ink empty:hidden">
        {message}
      </p>
      <p role="status" className="text-chat mt-3 empty:hidden">
        {isChecking && CHECKING_NOTE}
      </p>
    </CaptureLayout>
  );
}

/** 장면을 뽑지 못했으면 null이다. 한 장면을 놓쳐도 영상은 이어서 찍는다. */
async function checkFrame(
  video: HTMLVideoElement,
  atMs: number,
): Promise<CheckedFrame | null> {
  try {
    const photo = await takePhoto(video, FRAME_SIZE);
    const found = await findObjects('surroundings', photo);
    const isFloor = atMs >= ROOM_SECONDS * 1000;
    return {
      atMs,
      photo,
      foundObjects: found && isFloor ? dropOwnBody(found) : found,
    };
  } catch (error) {
    reportError(error);
    return null;
  }
}

function getTitle(progress: Progress): string {
  if (progress.type !== 'filming') {
    return '주변을 찍어 주세요';
  }
  return progress.leftSeconds > SURROUNDINGS_SECONDS - ROOM_SECONDS
    ? '천천히 한 바퀴 돌아 주세요'
    : '책상 아래와 바닥을 비춰 주세요';
}

function getButtonLabel({
  type,
}: Exclude<Progress, { type: 'cluttered' }>): string {
  switch (type) {
    case 'ready':
      return '주변 찍기';
    case 'filming':
      return '그만 찍기';
    case 'checking':
      return '영상을 확인하는 중';
    case 'unsent':
      return '다시 시도하기';
    default:
      throw new Error(`처리하지 않은 상태: ${type satisfies never}`);
  }
}
