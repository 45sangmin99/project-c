'use client';

import { IconCheck, IconChevronDown } from '@tabler/icons-react';
import { joinClassNames } from '@/lib/class-names';
import { Icon } from './icon';
import { Popover } from './popover';
import styles from './popover.module.css';

interface SelectMenuOption<Value extends string> {
  readonly value: Value;
  readonly label: string;
}

interface SelectMenuProps<Value extends string> {
  readonly label: string;
  readonly options: readonly SelectMenuOption<Value>[];
  /** 고르지 않았으면 null이다. */
  readonly value: Value | null;
  readonly onChange: (value: Value | null) => void;
}

export function SelectMenu<Value extends string>({
  label,
  options,
  value,
  onChange,
}: SelectMenuProps<Value>) {
  const selected = options.find((option) => option.value === value);
  const choices = [{ value: null, label: `전체 ${label}` }, ...options];
  return (
    <Popover
      triggerClassName={joinClassNames(
        styles.filter,
        selected && styles.applied,
      )}
      triggerLabel={selected && `${label}: ${selected.label}`}
      trigger={
        <>
          {selected?.label ?? label}
          <Icon icon={IconChevronDown} size={16} />
        </>
      }
    >
      {choices.map((choice) => (
        <button
          key={choice.value ?? ''}
          type="button"
          className={styles.item}
          aria-pressed={choice.value === value}
          onClick={() => onChange(choice.value)}
        >
          {choice.label}
          {choice.value === value && <Icon icon={IconCheck} size={16} />}
        </button>
      ))}
    </Popover>
  );
}
