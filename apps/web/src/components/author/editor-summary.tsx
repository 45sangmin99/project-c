import type { ReactNode } from 'react';
import { TextButton } from '../ui/button';
import { focusField } from './focus-field';
import type { MissingField } from './missing-fields';
import type { EditorProgress } from './progress';

interface EditorSummaryProps {
  readonly progress: EditorProgress;
  readonly missingFields: readonly MissingField[];
  readonly action: ReactNode;
}

/** 공개까지 무엇이 남았는지 알려 주고, 고칠 곳으로 바로 옮겨 준다. */
export function EditorSummary({
  progress,
  missingFields,
  action,
}: EditorSummaryProps) {
  return (
    <div className="mt-6 flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
      <div className="max-w-[760px]">
        <p className="title-page text-ink">{progress.title}</p>
        <p className="text-post mt-1.5 leading-[1.7]">{progress.text}</p>
        {missingFields.length > 0 && (
          <ul
            aria-label="빠진 항목"
            className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1.5"
          >
            {missingFields.map(({ fieldId, label }) => (
              <li key={fieldId}>
                <TextButton onClick={() => focusField(fieldId)}>
                  {label}
                </TextButton>
              </li>
            ))}
          </ul>
        )}
      </div>
      {action}
    </div>
  );
}
