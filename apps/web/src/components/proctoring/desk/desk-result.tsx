'use client';

import type { FoundObject } from '@project-c/contracts';
import { useState } from 'react';
import { Button } from '../../ui/button';
import { acceptPhoto } from '../identity/photo-api';
import { CaptureLayout } from '../phone/capture-layout';
import { OBJECT_NAMES } from './desk-labels';
import { PhotoWithBoxes } from './photo-with-boxes';

interface DeskResultProps {
  readonly sessionId: string;
  readonly photoId: string;
  readonly photoUrl: string;
  /** 확인하지 못했으면 null이다. */
  readonly foundObjects: readonly FoundObject[] | null;
  readonly onRetake: () => void;
  readonly onAccepted: () => Promise<void>;
}

/** 찾은 물건을 치우고 다시 찍거나, 물건마다 “치울 물건이 아닙니다”를 골라 넘어간다. */
export function DeskResult({
  sessionId,
  photoId,
  photoUrl,
  foundObjects,
  onRetake,
  onAccepted,
}: DeskResultProps) {
  const [dismissed, setDismissed] = useState<readonly number[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const objects = (foundObjects ?? []).map((object, index) => ({
    ...object,
    isDismissed: dismissed.includes(index),
  }));
  const canLeave = objects.every(({ isDismissed }) => isDismissed);
  const { title, text } = describeResult(foundObjects);

  async function accept(): Promise<void> {
    setIsSaving(true);
    setMessage(null);
    try {
      await acceptPhoto('phone', sessionId, photoId, dismissed);
      await onAccepted();
    } catch (error) {
      reportError(error);
      setMessage('넘어가지 못했습니다. 네트워크를 확인하고 다시 눌러 주세요.');
    }
    setIsSaving(false);
  }

  return (
    <CaptureLayout
      guide={
        <div role="status">
          <h1 className="title-page">{title}</h1>
          <p className="mt-2 leading-[1.7]">{text}</p>
        </div>
      }
      media={
        <PhotoWithBoxes
          src={photoUrl}
          label="올린 책상 사진"
          objects={objects}
        />
      }
    >
      {objects.length > 0 && (
        <ul className="mt-4 divide-y divide-line-row border-y border-line">
          {objects.map(({ name, isDismissed }, index) => (
            <li
              // 같은 이름이 여러 개일 수 있고 순서는 바뀌지 않는다.
              key={index}
              className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3"
            >
              <span className="font-semibold text-ink">
                {index + 1} {OBJECT_NAMES[name]}
              </span>
              <label className="flex min-h-11 cursor-pointer items-center gap-2.5">
                <input
                  type="checkbox"
                  className="size-5!"
                  checked={isDismissed}
                  disabled={isSaving}
                  onChange={({ target }) =>
                    setDismissed((previous) =>
                      target.checked
                        ? [...previous, index]
                        : previous.filter((other) => other !== index),
                    )
                  }
                />
                치울 물건이 아닙니다
              </label>
            </li>
          ))}
        </ul>
      )}
      <p role="alert" className="text-chat mt-3 text-red empty:hidden">
        {message}
      </p>
      <div className="mt-4 grid grid-cols-2 gap-2.5">
        <Button
          variant={canLeave ? 'secondary' : 'primary'}
          size="large"
          disabled={isSaving}
          onClick={onRetake}
        >
          {objects.length > 0 ? '치우고 다시 찍기' : '다시 찍기'}
        </Button>
        <Button
          variant={canLeave ? 'primary' : 'secondary'}
          size="large"
          disabled={!canLeave || isSaving}
          onClick={() => {
            accept().catch(reportError);
          }}
        >
          다음으로
        </Button>
      </div>
    </CaptureLayout>
  );
}

function describeResult(foundObjects: readonly FoundObject[] | null): {
  title: string;
  text: string;
} {
  if (foundObjects === null) {
    return {
      title: '물건이 있는지 확인하지 못했습니다',
      text: '이대로 넘어가도 시험을 볼 수 있습니다. 담당자에게는 자동으로 확인하지 못했다고 알리고 사진을 보여 줍니다.',
    };
  }
  if (foundObjects.length === 0) {
    return {
      title: '치워야 할 물건을 찾지 못했습니다',
      text: '자동 확인은 물건을 놓칠 수 있습니다. 남은 것이 없는지 한 번 더 보고 넘어가세요.',
    };
  }
  return {
    title: '치워야 할 물건이 보입니다',
    text: '모니터, 노트북, 키보드, 마우스, 컴퓨터 본체 말고는 모두 치우고 다시 찍어 주세요. 자동 확인은 틀릴 수 있습니다. 물건이 없는 자리이거나 치울 수 없는 물건이면 ‘치울 물건이 아닙니다’를 고르고 넘어가세요. 고른 내용과 이 사진은 담당자가 봅니다.',
  };
}
