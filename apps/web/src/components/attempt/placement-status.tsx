'use client';

import type { ProctoringPhotos } from '@project-c/contracts';
import { useEffect, useState } from 'react';
import { PlacementResult } from '../proctoring/desk/placement-result';
import { REMOTE_SHOT_SECONDS } from '../proctoring/desk/placement-shot';
import {
  findPhoto,
  hasFinishedPlacement,
  shouldRetakePlacement,
} from '../proctoring/desk/preparation-progress';
import {
  acceptPhoto,
  createPhotoUrl,
  requestPlacementShot,
} from '../proctoring/identity/photo-api';
import { Button } from '../ui/button';

/** 휴대폰이 요청을 받아 숫자를 세고, 사진을 확인하고(길면 30초), 올리기까지 넉넉하게 기다린다. */
const SHOT_TIMEOUT_MS = 50_000;

interface PlacementStatusProps {
  /** 아직 감독을 만들고 있으면 undefined다. */
  readonly sessionId: string | undefined;
  readonly found: ProctoringPhotos | null;
  readonly onChanged: () => Promise<unknown>;
  readonly canSkip: boolean;
  readonly isSkipped: boolean;
  readonly onSkipChange: (isSkipped: boolean) => void;
}

/** 휴대폰을 세우면 화면이 보이지 않으므로, 찍기와 확인을 컴퓨터에서도 할 수 있다. */
export function PlacementStatus({
  sessionId,
  found,
  onChanged,
  canSkip,
  isSkipped,
  onSkipChange,
}: PlacementStatusProps) {
  const [isBusy, setIsBusy] = useState(false);
  /** 찍으라고 눌렀을 때 있던 사진. 새 사진이 올 때까지 기다린다. 누르지 않았으면 undefined다. */
  const [previousId, setPreviousId] = useState<string | null>();
  const [message, setMessage] = useState<string | null>(null);
  const photo = findPhoto(found, 'placement');
  const isWaitingShot =
    previousId !== undefined && (photo?.id ?? null) === previousId;

  useEffect(() => {
    if (!isWaitingShot) {
      // 새 사진을 받았으면 요청을 잊는다. 휴대폰을 바꿔 사진이 다시 없어져도 찍는 중으로 보지 않게 한다.
      setPreviousId(undefined);
      return;
    }
    const timer = setTimeout(() => {
      setPreviousId(undefined);
      setMessage(
        '휴대폰이 사진을 보내지 않았습니다. 휴대폰 화면이 켜져 있고 자리를 맞추는 화면인지 확인한 다음 다시 눌러 주세요.',
      );
    }, SHOT_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [isWaitingShot]);

  async function run(
    task: () => Promise<void>,
    failureMessage: string,
  ): Promise<void> {
    setIsBusy(true);
    setMessage(null);
    try {
      await task();
    } catch (error) {
      reportError(error);
      setMessage(failureMessage);
    }
    setIsBusy(false);
  }

  function shoot(id: string): void {
    run(async () => {
      await requestPlacementShot(id);
      setPreviousId(photo?.id ?? null);
    }, '휴대폰에 알리지 못했습니다. 네트워크를 확인하고 다시 눌러 주세요.').catch(
      reportError,
    );
  }

  function accept(id: string, photoId: string): void {
    run(async () => {
      await acceptPhoto('computer', id, photoId);
      await onChanged();
    }, '확인하지 못했습니다. 다시 눌러 주세요.').catch(reportError);
  }

  if (isSkipped) {
    return (
      <div className="mt-[3px] flex flex-wrap items-center gap-x-4 gap-y-2">
        <p className="text-chat">배치 확인 없이 연습합니다.</p>
        <Button size="small" onClick={() => onSkipChange(false)}>
          배치 확인하기
        </Button>
      </div>
    );
  }
  if (sessionId === undefined) {
    return null;
  }
  const shootButton = (label: string, isPrimary: boolean) => (
    <Button
      variant={isPrimary ? 'primary' : 'secondary'}
      size="large"
      disabled={isBusy || isWaitingShot}
      onClick={() => shoot(sessionId)}
    >
      {isWaitingShot ? '휴대폰이 찍고 있어요' : label}
    </Button>
  );
  const notice = (
    <>
      <p role="status" className="mt-3 leading-[1.7] text-ink empty:hidden">
        {isWaitingShot &&
          `휴대폰이 ${REMOTE_SHOT_SECONDS}초를 센 다음 찍습니다. 손을 키보드에 올리고 화면을 봐 주세요.`}
      </p>
      <p role="alert" className="text-chat mt-2 text-red empty:hidden">
        {message}
      </p>
    </>
  );
  if (hasFinishedPlacement(found)) {
    return (
      <>
        <div className="mt-[3px] flex flex-wrap items-center gap-x-4 gap-y-2">
          <p className="text-chat">
            배치 사진을 올렸어요. 손까지 보이는 자리면 휴대폰을 그대로 두세요.
          </p>
          {shootButton('배치 다시 찍기', false)}
        </div>
        {notice}
      </>
    );
  }
  if (photo?.check && !isWaitingShot) {
    const shouldRetake = shouldRetakePlacement(photo.check);
    return (
      <>
        <p className="mt-2 mb-4 leading-[1.7]">
          모니터, 상반신, 손이 모두 보이는지 확인해 주세요.
        </p>
        <div className="max-w-[640px]">
          <PlacementResult
            photoUrl={createPhotoUrl(sessionId, photo.id)}
            check={photo.check}
          />
        </div>
        <div className="mt-4 flex flex-wrap gap-2.5">
          <Button
            variant={shouldRetake ? 'secondary' : 'primary'}
            size="large"
            disabled={isBusy}
            onClick={() => accept(sessionId, photo.id)}
          >
            모두 보입니다
          </Button>
          {shootButton('배치 다시 찍기', shouldRetake)}
        </div>
        {notice}
      </>
    );
  }
  return (
    <>
      <p className="mt-2 mb-6 leading-[1.7]">
        모니터, 상반신, 손이 함께 나오게 세우고 충전기를 연결해 주세요. 자리에
        앉아 버튼을 누르면 휴대폰이 사진을 찍습니다.
      </p>
      {shootButton('배치 사진 찍기', true)}
      {notice}
      {canSkip && (
        <div className="mt-8 flex flex-wrap items-center gap-x-4 gap-y-2">
          <Button onClick={() => onSkipChange(true)}>
            배치 확인 없이 연습하기
          </Button>
          <p className="text-chat">
            휴대폰에서 건너뛰었으면 여기에서도 눌러 주세요.
          </p>
        </div>
      )}
    </>
  );
}
