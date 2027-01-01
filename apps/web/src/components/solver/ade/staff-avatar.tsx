import { useConversation } from './ade-context';
import { joinClasses } from './join-classes';

const colors = [
  'bg-(--ade-person-bg) text-(--ade-person-ink)',
  'bg-(--ade-person-1) text-(--ade-person-1-ink)',
  'bg-(--ade-person-2) text-(--ade-person-2-ink)',
  'bg-(--ade-person-3) text-(--ade-person-3-ink)',
] as const;
const sizes = {
  small: 'size-6.5 rounded-[9px] text-(length:--ade-xs)',
  medium: 'size-8.5 rounded-[12px] text-(length:--ade-m)',
  large: 'size-10.5 rounded-[12px] text-(length:--ade-m)',
} as const;

interface StaffAvatarProps {
  readonly id: string;
  readonly size?: keyof typeof sizes;
}

/** 이름의 끝 두 글자와 사람마다 다른 색으로 구별한다. */
export function StaffAvatar({ id, size = 'medium' }: StaffAvatarProps) {
  const { talks } = useConversation();
  const index = talks.findIndex(({ person }) => person.id === id);
  return (
    <span
      aria-hidden
      className={joinClasses(
        'grid shrink-0 place-items-center font-semibold',
        colors[Math.max(0, index) % colors.length],
        sizes[size],
      )}
    >
      {talks.at(index)?.person.name.slice(-2)}
    </span>
  );
}
