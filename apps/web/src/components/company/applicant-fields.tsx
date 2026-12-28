'use client';

import { IconPlus } from '@tabler/icons-react';
import { useState, type FormEvent } from 'react';
import { Button } from '../ui/button';
import { TextInput } from '../ui/fields';
import { Icon } from '../ui/icon';
import { FieldError } from './field-error';
import { InviteTable } from './invite-table';

interface ApplicantFieldsProps {
  /** 빠졌을 때 초점을 옮길 요소의 id */
  readonly id: string;
  readonly names: readonly string[];
  /** YYYY-MM-DD. 아직 정하지 않았으면 null이다. */
  readonly endsOn: string | null;
  readonly error?: string;
  readonly onChange: (names: readonly string[]) => void;
}

/** 이름을 쉼표로 나눠 한꺼번에 추가한다. */
export function ApplicantFields({
  id,
  names,
  endsOn,
  error,
  onChange,
}: ApplicantFieldsProps) {
  const [text, setText] = useState('');
  /** 이미 있어서 추가하지 않은 이름 */
  const [skippedNames, setSkippedNames] = useState<readonly string[]>([]);

  function addNames(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    const entered = text
      .split(/[,\n]/)
      .map((name) => name.trim())
      .filter(Boolean);
    const isRepeated = (name: string, index: number): boolean =>
      names.includes(name) || entered.indexOf(name) !== index;
    onChange([
      ...names,
      ...entered.filter((name, index) => !isRepeated(name, index)),
    ]);
    setSkippedNames([...new Set(entered.filter(isRepeated))]);
    setText('');
  }

  function removeName(removed: string): void {
    onChange(names.filter((name) => name !== removed));
    // 누른 버튼이 사라지므로 초점을 입력 칸으로 옮긴다.
    document.getElementById(id)?.focus();
  }

  return (
    <section aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`} className="title-studio">
        지원자와 응시 링크
      </h2>
      <p className="mt-[5px] mb-[18px] leading-[1.65]">
        시험을 만들면 지원자마다 다른 링크를 발급합니다. 링크 하나로 한 번만
        응시할 수 있습니다. 링크는 메일로 보내지 않으니 시험 목록에서 복사해
        직접 전해 주세요.
      </p>
      <form onSubmit={addNames}>
        <label htmlFor={id} className="label-field mb-[7px] block text-ink">
          지원자 이름
        </label>
        <div className="flex gap-[9px]">
          <TextInput
            id={id}
            value={text}
            autoComplete="off"
            placeholder="여러 명이면 쉼표로 나눠 적습니다"
            aria-invalid={error !== undefined}
            aria-describedby={`${id}-error`}
            onChange={(event) => setText(event.target.value)}
          />
          <Button type="submit" size="large">
            <Icon icon={IconPlus} size={16} />
            추가
          </Button>
        </div>
        <FieldError id={`${id}-error`}>{error}</FieldError>
        <p role="status" className="text-cell mt-[7px] empty:hidden">
          {skippedNames.length > 0 &&
            `이미 있는 이름은 추가하지 않았어요: ${skippedNames.join(', ')}. 이름이 같은 지원자는 구분할 말을 붙여 주세요.`}
        </p>
      </form>
      {names.length > 0 && (
        <div className="mt-[18px]">
          <InviteTable names={names} endsOn={endsOn} onRemove={removeName} />
        </div>
      )}
      <p className="text-chat mt-3.5 text-muted">
        지원자가 시작하면 링크가 ‘사용한 링크’로 바뀌고, 그 링크로는 새로 응시할
        수 없습니다.
      </p>
    </section>
  );
}
