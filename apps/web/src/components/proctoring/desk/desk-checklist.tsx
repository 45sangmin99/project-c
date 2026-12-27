'use client';

import { type DeskItem, deskItemSchema } from '@project-c/contracts';
import { useState } from 'react';
import { Button } from '../../ui/button';
import { saveChecklist } from '../identity/photo-api';
import { CHECKLIST_LABELS } from './desk-labels';

interface DeskChecklistProps {
  readonly sessionId: string;
  readonly onSaved: () => Promise<void>;
}

/** 하나씩 보고 확인하도록 “모두 확인” 버튼을 두지 않는다. */
export function DeskChecklist({ sessionId, onSaved }: DeskChecklistProps) {
  const [cleared, setCleared] = useState<readonly DeskItem[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const leftCount = deskItemSchema.options.length - cleared.length;

  async function save(): Promise<void> {
    setIsSaving(true);
    setMessage(null);
    try {
      await saveChecklist(sessionId, cleared);
      await onSaved();
    } catch (error) {
      reportError(error);
      setMessage('저장하지 못했습니다. 네트워크를 확인하고 다시 눌러 주세요.');
    }
    setIsSaving(false);
  }

  return (
    <>
      <h1 className="title-page">책상을 정리해 주세요</h1>
      <p className="mt-2 leading-[1.7]">
        책상 위와 손이 닿는 곳에서 아래 물건을 치우고 하나씩 확인해 주세요.
        처음부터 없었으면 바로 확인하면 됩니다.
      </p>
      <fieldset
        className="mt-5 grid gap-2.5 border-0 p-0 landscape-phone:grid-cols-2"
        disabled={isSaving}
      >
        <legend className="sr-only">치운 물건</legend>
        {deskItemSchema.options.map((item) => (
          <label
            key={item}
            className="flex cursor-pointer items-center gap-[13px] rounded-control border border-control-border-hover px-[18px] py-[15px] has-checked:border-blue has-checked:bg-blue-selected"
          >
            <input
              type="checkbox"
              className="size-5!"
              checked={cleared.includes(item)}
              onChange={({ target }) =>
                setCleared((previous) =>
                  target.checked
                    ? [...previous, item]
                    : previous.filter((other) => other !== item),
                )
              }
            />
            <strong className="font-semibold text-ink">
              {CHECKLIST_LABELS[item]}
            </strong>
          </label>
        ))}
      </fieldset>
      <p role="alert" className="text-chat mt-3 text-red empty:hidden">
        {message}
      </p>
      <Button
        variant="primary"
        size="large"
        className="mt-5 w-full"
        disabled={leftCount > 0 || isSaving}
        onClick={() => {
          save().catch(reportError);
        }}
      >
        {leftCount > 0
          ? `${leftCount}개를 더 확인해 주세요`
          : '모두 치웠습니다'}
      </Button>
    </>
  );
}
