import styles from './tabs.module.css';

export interface TabOption<Value extends string> {
  readonly value: Value;
  readonly label: string;
  readonly count?: number;
}

interface TabsProps<Value extends string> {
  readonly label: string;
  readonly options: readonly TabOption<Value>[];
  readonly value: Value;
  readonly onChange: (value: Value) => void;
  /** underline은 페이지 안의 내용을, chips는 목록의 종류를 바꿀 때 쓴다. */
  readonly variant?: 'underline' | 'chips';
}

export function Tabs<Value extends string>({
  label,
  options,
  value,
  onChange,
  variant = 'underline',
}: TabsProps<Value>) {
  return (
    <div className={styles[variant]} role="group" aria-label={label}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
        >
          {option.label}
          {option.count !== undefined && (
            <span className={styles.count}>{option.count}</span>
          )}
        </button>
      ))}
    </div>
  );
}
