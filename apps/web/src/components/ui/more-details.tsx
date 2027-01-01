import { IconChevronDown } from '@tabler/icons-react';
import type { ReactNode } from 'react';
import { joinClassNames } from '@/lib/class-names';
import { Icon } from './icon';

interface MoreDetailsProps {
  readonly summary: string;
  readonly className?: string;
  readonly children: ReactNode;
}

/** 모두가 읽지 않아도 되는 긴 설명을 접어 둔다. */
export function MoreDetails({
  summary,
  className,
  children,
}: MoreDetailsProps) {
  return (
    <details className={joinClassNames('group text-cell', className)}>
      <summary className="inline-flex min-h-7 cursor-pointer list-none items-center gap-1 font-medium text-ink hover:underline [&::-webkit-details-marker]:hidden">
        {summary}
        <Icon
          icon={IconChevronDown}
          size={15}
          className="text-muted group-open:rotate-180"
        />
      </summary>
      <div className="mt-2">{children}</div>
    </details>
  );
}
