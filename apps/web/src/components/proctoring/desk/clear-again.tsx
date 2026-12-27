'use client';

import type { DetectedPart, FoundObject } from '@project-c/contracts';
import { Button } from '../../ui/button';
import { CaptureLayout } from '../phone/capture-layout';
import { describeClutter } from './clutter-text';
import { PhotoWithBoxes } from './photo-with-boxes';
import { useObjectUrl } from './use-object-url';

export interface ClutteredPhoto {
  readonly photo: Blob;
  readonly objects: readonly FoundObject[];
}

interface ClearAgainProps {
  readonly photos: readonly ClutteredPhoto[];
  readonly missingParts?: readonly DetectedPart[];
  readonly buttonLabel: string;
  readonly onRetake: () => void;
}

/** 치울 것이 어디에 있는지 보여 주고 다시 찍게 한다. 응시자가 고를 것은 없다. */
export function ClearAgain({
  photos,
  missingParts,
  buttonLabel,
  onRetake,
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
          <h1 className="title-page">
            {hasClutter ? '치우고 다시 찍어 주세요' : '다시 찍어 주세요'}
          </h1>
          {texts.map((text) => (
            <p key={text} className="mt-2 leading-[1.7] text-ink">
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
    >
      <Button
        variant="primary"
        size="large"
        className="mt-4 w-full"
        onClick={onRetake}
      >
        {buttonLabel}
      </Button>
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
