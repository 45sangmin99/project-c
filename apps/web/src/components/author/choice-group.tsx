import { joinClassNames } from '@/lib/class-names';
import { FieldNote } from './field-note';
import { getMissingTextId, MissingText } from './missing-text';

interface ChoiceGroupProps<Value extends string | number> {
  /** 빠진 항목으로 옮겨 갈 때 초점을 받는 첫 입력의 id */
  readonly id: string;
  readonly legend: string;
  readonly options: readonly {
    readonly value: Value;
    readonly label: string;
  }[];
  /** 아직 고르지 않았으면 null이다. */
  readonly value: Value | null;
  readonly onChange: (value: Value) => void;
  /** 고르지 않았다고 알리는 말 */
  readonly missingText: string | false;
  /** 운영자가 고쳐 달라고 적은 것 */
  readonly ask?: string;
  readonly isReadOnly: boolean;
}

/** 짧은 값 몇 개 가운데 하나를 고른다. */
export function ChoiceGroup<Value extends string | number>({
  id,
  legend,
  options,
  value,
  onChange,
  missingText,
  ask,
  isReadOnly,
}: ChoiceGroupProps<Value>) {
  return (
    <fieldset
      disabled={isReadOnly}
      aria-describedby={missingText ? getMissingTextId(id) : undefined}
    >
      <legend className="label-field mb-[7px] text-ink">{legend}</legend>
      <div className="grid grid-cols-3 gap-[9px]">
        {options.map((option, index) => (
          <label
            key={option.value}
            className={joinClassNames(
              'relative grid h-[42px] place-items-center rounded-control border text-[0.875rem] has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-focus',
              !isReadOnly && 'cursor-pointer',
              option.value === value
                ? 'border-(--filter-on-border) bg-(--type-on-bg) font-[680] text-(--related-ink)'
                : 'bg-surface font-medium',
              option.value !== value &&
                (missingText ? 'border-red' : 'border-control-border'),
            )}
          >
            <input
              id={index === 0 ? id : undefined}
              type="radio"
              name={id}
              checked={option.value === value}
              onChange={() => onChange(option.value)}
              className="absolute inset-0 m-0! size-full! cursor-[inherit] opacity-0"
            />
            {option.label}
          </label>
        ))}
      </div>
      {ask !== undefined && <FieldNote>{ask}</FieldNote>}
      {missingText && <MissingText fieldId={id}>{missingText}</MissingText>}
    </fieldset>
  );
}
