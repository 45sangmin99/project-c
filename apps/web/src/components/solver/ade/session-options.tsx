import type { WorkspaceThinking } from '@project-c/contracts';
import {
  IconBolt,
  IconChevronDown,
  IconShieldCheck,
} from '@tabler/icons-react';
import { useConversation, useWork } from './ade-context';
import { AssistantIcon, useAssistant } from './assistant-icon';
import { MenuButton } from './menu-button';
import type { Session } from './sessions-state';

const efforts: Readonly<Record<WorkspaceThinking, string>> = {
  off: '끄기',
  minimal: '아주 낮음',
  low: '낮음',
  medium: '보통',
  high: '높음',
  xhigh: '매우 높음',
  max: '최대',
};
const look =
  'inline-flex h-7.5 min-w-0 items-center gap-1.5 rounded-[8px] px-2 text-(length:--ade-m) text-(--ade-muted) enabled:hover:bg-(--ade-hover) aria-expanded:bg-(--ade-hover)';

/** 모델은 문제를 시작할 때 정해지므로 추론 강도만 바꾼다. */
export function ModelMenu({ session }: { readonly session: Session }) {
  const { send, isBlocked } = useWork();
  const { link } = useConversation();
  const { info } = useAssistant();
  const model = link.current.model ?? info?.name ?? 'AI';
  const { id, levels, thinking } = session;
  if (!levels.length) {
    return (
      <span className="flex min-w-0 items-center gap-1.5 px-2 text-(length:--ade-m) text-(--ade-muted)">
        <AssistantIcon />
        <span className="truncate">{model}</span>
      </span>
    );
  }
  return (
    <MenuButton
      name="추론 강도"
      disabled={isBlocked}
      className={look}
      entries={[
        { title: '추론 강도' },
        ...levels.map((level) => ({
          label: efforts[level],
          isOn: level === thinking,
          onSelect: () =>
            send({
              type: 'session.update',
              data: { session: id, thinking: level },
            }),
        })),
      ]}
    >
      <AssistantIcon />
      <span className="truncate">{model}</span>
      {thinking && <span className="shrink-0">{efforts[thinking]}</span>}
      <IconChevronDown size={14} aria-hidden />
    </MenuButton>
  );
}

const approvals = {
  ask: {
    label: '실행 전 확인',
    note: '파일을 고치거나 명령을 실행하기 전에 묻습니다',
    icon: IconShieldCheck,
  },
  auto: {
    label: '자동 실행',
    note: '묻지 않고 파일을 고치고 명령을 실행합니다',
    icon: IconBolt,
  },
} as const;

export function ApprovalMenu({ session }: { readonly session: Session }) {
  const { send, isBlocked, can } = useWork();
  if (!can('approval')) {
    return null;
  }
  const { label, icon: Icon } = approvals[session.approval];
  return (
    <MenuButton
      name="실행 방식"
      disabled={isBlocked}
      className={look}
      entries={(['ask', 'auto'] as const).map((approval) => {
        const { icon: ItemIcon, ...item } = approvals[approval];
        return {
          ...item,
          icon: <ItemIcon size={16} />,
          isOn: approval === session.approval,
          onSelect: () =>
            send({
              type: 'session.update',
              data: { session: session.id, approval },
            }),
        };
      })}
    >
      <Icon size={15} aria-hidden />
      <span className="truncate">{label}</span>
      <IconChevronDown size={14} aria-hidden />
    </MenuButton>
  );
}
