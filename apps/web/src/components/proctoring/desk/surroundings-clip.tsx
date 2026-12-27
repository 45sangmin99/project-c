'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Button } from '../../ui/button';
import { uploadPhoto } from '../identity/photo-api';
import { CaptureLayout } from '../phone/capture-layout';
import { recordClip } from './record-clip';
import { StepCamera } from './step-camera';
import { useObjectUrl } from './use-object-url';

const CLIP_SECONDS = 10;

interface SurroundingsClipProps {
  readonly sessionId: string;
  readonly stream: MediaStream | null;
  readonly isCameraLive: boolean;
  readonly controls: ReactNode;
  readonly onUploaded: () => Promise<void>;
}

/** 책상과 주변을 짧게 찍고, 확인한 영상만 올린다. */
export function SurroundingsClip({
  sessionId,
  stream,
  isCameraLive,
  controls,
  onUploaded,
}: SurroundingsClipProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const recordingRef = useRef<AbortController | null>(null);
  const [leftSeconds, setLeftSeconds] = useState<number | null>(null);
  const [clip, setClip] = useState<Blob | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const clipUrl = useObjectUrl(clip);

  // 전화를 받거나 다른 앱으로 넘어가면 검은 화면만 찍히므로 그만둔다.
  useEffect(() => {
    if (!isCameraLive) {
      recordingRef.current?.abort();
    }
  }, [isCameraLive]);
  useEffect(() => () => recordingRef.current?.abort(), []);

  async function record(source: MediaStream): Promise<void> {
    const recording = new AbortController();
    recordingRef.current = recording;
    setMessage(null);
    setLeftSeconds(CLIP_SECONDS);
    const timer = setInterval(
      () => setLeftSeconds((left) => Math.max(1, (left ?? 1) - 1)),
      1000,
    );
    try {
      setClip(await recordClip(source, CLIP_SECONDS * 1000, recording.signal));
    } catch (error) {
      if (!recording.signal.aborted) {
        reportError(error);
      }
      setMessage('영상을 끝까지 찍지 못했습니다. 다시 찍어 주세요.');
    }
    clearInterval(timer);
    setLeftSeconds(null);
    recordingRef.current = null;
  }

  async function upload(image: Blob): Promise<void> {
    setIsUploading(true);
    setMessage(null);
    try {
      await uploadPhoto({
        device: 'phone',
        sessionId,
        kind: 'surroundings',
        image,
      });
      await onUploaded();
    } catch (error) {
      reportError(error);
      setMessage(
        '영상을 올리지 못했습니다. 네트워크를 확인하고 다시 눌러 주세요.',
      );
    }
    setIsUploading(false);
  }

  if (clip && clipUrl !== null) {
    return (
      <CaptureLayout
        guide={
          <>
            <h1 className="title-page">찍은 영상을 확인해 주세요</h1>
            <p className="mt-2 leading-[1.7]">
              책상과 주변이 모두 보이고, 신분증이나 보이면 안 되는 개인정보가
              없으면 올려 주세요. 담당자가 이 영상을 봅니다.
            </p>
          </>
        }
        media={
          <video
            src={clipUrl}
            autoPlay
            loop
            muted
            playsInline
            controls
            aria-label="방금 찍은 책상과 주변"
            className="max-h-[52dvh] w-full rounded-control bg-ink object-contain landscape-phone:max-h-[calc(100dvh-24px)]"
          />
        }
      >
        <p role="alert" className="text-chat mt-3 text-red empty:hidden">
          {message}
        </p>
        <div className="mt-4 grid grid-cols-[1fr_2fr] gap-2.5">
          <Button
            size="large"
            disabled={isUploading}
            onClick={() => {
              setClip(null);
              setMessage(null);
            }}
          >
            다시 찍기
          </Button>
          <Button
            variant="primary"
            size="large"
            disabled={isUploading}
            onClick={() => {
              upload(clip).catch(reportError);
            }}
          >
            {isUploading ? '올리는 중' : '이 영상 올리기'}
          </Button>
        </div>
      </CaptureLayout>
    );
  }
  const isRecording = leftSeconds !== null;
  return (
    <CaptureLayout
      guide={
        <>
          <h1 className="title-page">책상과 주변을 찍어 주세요</h1>
          <p className="mt-2 leading-[1.7]">
            <strong className="font-semibold text-ink">
              먼저 신분증을 카메라에 보이지 않는 곳에 치워 주세요.
            </strong>{' '}
            버튼을 누르고 {CLIP_SECONDS}초 동안 책상 위, 책상 아래, 모니터 옆,
            의자 주변을 천천히 비춰 주세요. 소리는 녹음하지 않습니다.
          </p>
        </>
      }
      media={
        <StepCamera stream={stream} videoRef={videoRef}>
          {isRecording && (
            <p
              role="timer"
              className="title-page absolute top-3 left-3 flex items-center gap-2 rounded-control bg-ink px-3 py-1.5 text-on-fill tabular-nums"
            >
              <span
                aria-hidden="true"
                className="size-3 rounded-round bg-red"
              />
              {leftSeconds}
            </p>
          )}
        </StepCamera>
      }
    >
      <p role="alert" className="text-chat mt-3 text-red empty:hidden">
        {message}
      </p>
      <Button
        variant="primary"
        size="large"
        className="mt-4 w-full"
        disabled={!stream || !isCameraLive || isRecording}
        onClick={() => {
          if (stream) {
            record(stream).catch(reportError);
          }
        }}
      >
        {isRecording ? '찍는 중' : `${CLIP_SECONDS}초 동안 찍기`}
      </Button>
      {!isRecording && (
        <div className="mt-3 flex flex-wrap items-center gap-3">{controls}</div>
      )}
    </CaptureLayout>
  );
}
