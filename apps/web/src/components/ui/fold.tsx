import { IconChevronDown } from '@tabler/icons-react';
import type { ReactNode } from 'react';
import { Icon } from './icon';

interface FoldProps {
  readonly title: string;
  readonly children: ReactNode;
}

/** 제목만 보여 주고 누르면 펼치는 줄. 여러 개를 이어 놓는다. */
export function Fold({ title, children }: FoldProps) {
  return (
    <details className="group border-b border-line-row">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-3.5 font-[630] text-ink hover:underline [&::-webkit-details-marker]:hidden">
        {title}
        <Icon
          icon={IconChevronDown}
          size={18}
          className="shrink-0 text-muted group-open:rotate-180"
        />
      </summary>
      <div className="pb-5 leading-[1.7]">{children}</div>
    </details>
  );
}
