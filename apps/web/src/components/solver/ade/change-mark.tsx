import {
  IconSquareDot,
  IconSquareMinus,
  IconSquarePlus,
} from '@tabler/icons-react';
import type { FileChange } from './git-state';

const marks = {
  added: { name: '추가', icon: IconSquarePlus, color: 'text-(--ade-add)' },
  modified: { name: '수정', icon: IconSquareDot, color: 'text-(--ade-warn)' },
  deleted: { name: '지움', icon: IconSquareMinus, color: 'text-(--ade-del)' },
};

/** 마지막 커밋과 견준 파일의 상태. 색과 모양을 함께 다르게 한다. */
export function ChangeMark({ kind }: { readonly kind: FileChange['kind'] }) {
  const { name, icon: Icon, color } = marks[kind];
  return (
    <span className={'shrink-0 ' + color} title={name}>
      <Icon size={14} aria-hidden />
      <span className="visually-hidden">{name}</span>
    </span>
  );
}
