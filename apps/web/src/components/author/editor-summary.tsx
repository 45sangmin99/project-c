import { IconChecklist, IconChevronDown } from '@tabler/icons-react';
import type { ReactNode } from 'react';
import { TextButton } from '../ui/button';
import { Icon } from '../ui/icon';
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
  if (missingFields.length > 0) {
    return (
      <details className="group mt-5 rounded-control border border-line bg-surface">
        <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3 text-cell marker:content-none max-md:flex-wrap max-md:gap-2">
          <Icon icon={IconChecklist} size={20} className="text-blue-hover" />
          <span className="font-semibold text-ink">
            남은 항목 {missingFields.length}개
          </span>
          <span className="text-muted max-md:order-last max-md:w-full">
            목록을 펼쳐 작성할 항목으로 바로 이동하세요.
          </span>
          <Icon
            icon={IconChevronDown}
            size={18}
            className="ml-auto shrink-0 text-muted group-open:rotate-180"
          />
        </summary>
        <ul
          aria-label="빠진 항목"
          className="mx-4 flex flex-wrap gap-x-5 gap-y-2 border-t border-line py-3"
        >
          {missingFields.map(({ fieldId, label }) => (
            <li key={fieldId}>
              <TextButton onClick={() => focusField(fieldId)}>
                {label}
              </TextButton>
            </li>
          ))}
        </ul>
      </details>
    );
  }
  return (
    <div className="mt-6 flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
      <div className="max-w-[760px]">
        <p className="title-studio text-ink">{progress.title}</p>
        <p className="text-reading mt-1.5 text-muted">{progress.text}</p>
      </div>
      {action}
    </div>
  );
}
