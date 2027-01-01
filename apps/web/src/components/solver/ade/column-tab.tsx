import type { ReactNode } from 'react';

interface ColumnTabProps {
  readonly isOn: boolean;
  readonly onSelect: () => void;
  readonly children: ReactNode;
}

/** 왼쪽과 오른쪽 칸 위의 탭 */
export function ColumnTab({ isOn, onSelect, children }: ColumnTabProps) {
  return (
    <button
      type="button"
      aria-current={isOn}
      onClick={onSelect}
      className="flex h-7.5 shrink-0 items-center gap-1.5 rounded-[8px] px-2.75 text-(length:--ade-m) whitespace-nowrap text-(--ade-muted) hover:bg-(--ade-hover) aria-[current=true]:bg-(--ade-hover) aria-[current=true]:font-medium aria-[current=true]:text-(--ade-ink)"
    >
      {children}
    </button>
  );
}
