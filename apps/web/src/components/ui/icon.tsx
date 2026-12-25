import type { Icon as TablerIcon } from '@tabler/icons-react';

interface IconProps {
  readonly icon: TablerIcon;
  readonly size?: number;
  readonly className?: string;
}

/** 옆에 글자나 aria-label이 있는 장식 아이콘. 작은 아이콘은 선을 굵게 그린다. */
export function Icon({ icon: Shape, size = 18, className }: IconProps) {
  return (
    <Shape
      size={size}
      stroke={size <= 15 ? 2 : 1.75}
      className={className}
      aria-hidden="true"
    />
  );
}
