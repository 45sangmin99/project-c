'use client';

import type { DetectedPart, FoundObject } from '@project-c/contracts';
import { Button } from '../../ui/button';
import { CaptureLayout } from '../phone/capture-layout';
import { type PhoneStepName, StepHeading } from '../phone/step-heading';
import { describeClutter } from './clutter-text';
import { PhotoWithBoxes } from './photo-with-boxes';
import { SubmitAsIs } from './submit-as-is';
import { useObjectUrl } from './use-object-url';

export interface ClutteredPhoto {
  readonly photo: Blob;
  readonly objects: readonly FoundObject[];
}

interface ClearAgainProps {
  readonly step: PhoneStepName;
  readonly photos: readonly ClutteredPhoto[];
  readonly missingParts?: readonly DetectedPart[];
  readonly isPractice: boolean;
  readonly buttonLabel: string;
  readonly isBusy?: boolean;
  /** 제출하지 못했을 때 보여 줄 말 */
  readonly message?: string | null;
  readonly onRetake: () => void;
  readonly onSubmit: () => void;
}

/** 치울 것이 어디에 있는지 보여 준다. 다시 찍을지 그대로 제출할지는 응시자가 고른다. */
export function ClearAgain({
  step,
  photos,
  missingParts,
  isPractice,
  buttonLabel,
  isBusy = false,
  message = null,
  onRetake,
  onSubmit,
}: ClearAgainProps) {
  const texts = describeClutter(
    photos.flatMap(({ objects }) => objects),
    missingParts,
  );
  const hasClutter = photos.some(({ objects }) => objects.length > 0);
  return (
    <CaptureLayout
      guide={
        <div role="status">
          <StepHeading step={step}>
            {hasClutter ? '치우고 다시 찍어 주세요' : '다시 찍어 주세요'}
          </StepHeading>
          {texts.map((text) => (
            <p key={text} className="mt-1 leading-[1.7] text-ink">
              {text}
            </p>
          ))}
        </div>
      }
      media={
        <div className="grid gap-3">
          {photos.map(({ photo, objects }, index) => (
            // 사진의 순서는 바뀌지 않는다.
            <ShownPhoto key={index} photo={photo} objects={objects} />
          ))}
        </div>
      }
      action={
        <>
          <Button
            variant="primary"
            size="large"
            className="w-full"
            disabled={isBusy}
            onClick={onRetake}
          >
            {buttonLabel}
          </Button>
          <SubmitAsIs
            isPractice={isPractice}
            hasClutter={hasClutter}
            isBusy={isBusy}
            className="mt-2.5 w-full"
            onSubmit={onSubmit}
          />
        </>
      }
    >
      <p role="alert" className="text-chat mt-3 text-red-ink empty:hidden">
        {message}
      </p>
    </CaptureLayout>
  );
}

function ShownPhoto({ photo, objects }: ClutteredPhoto) {
  const url = useObjectUrl(photo);
  return (
    url !== null && (
      <PhotoWithBoxes
        src={url}
        label="치울 것을 표시한 사진"
        objects={objects}
      />
    )
  );
}
