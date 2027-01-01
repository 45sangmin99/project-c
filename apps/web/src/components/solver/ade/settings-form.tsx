import { IconMoon, IconSun, IconSunMoon } from '@tabler/icons-react';
import type { ReactNode } from 'react';
import { useWork } from './ade-context';
import type { Settings } from './settings';

interface ChoiceGroupProps<Key extends keyof Settings> {
  readonly name: Key;
  readonly title: string;
  readonly note?: string;
  readonly choices: readonly {
    readonly value: Settings[Key];
    readonly label: string;
    readonly icon?: ReactNode;
  }[];
}

function ChoiceGroup<Key extends keyof Settings>({
  name,
  title,
  note,
  choices,
}: ChoiceGroupProps<Key>) {
  const { settings, changeSettings } = useWork();
  return (
    <fieldset>
      <legend className="mb-1.5 text-(length:--ade-m) font-medium">
        {title}
      </legend>
      <div className="flex gap-0.5 rounded-[10px] bg-(--ade-raise) p-0.5">
        {choices.map(({ value, label, icon }) => (
          <label
            key={value}
            className="relative flex h-7.5 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-[8px] text-(length:--ade-s) whitespace-nowrap text-(--ade-muted) has-checked:bg-(--ade-bg) has-checked:font-medium has-checked:text-(--ade-ink) has-focus-visible:outline-2 has-focus-visible:outline-(--ade-blue)"
          >
            <input
              type="radio"
              name={'ade-' + name}
              className="visually-hidden"
              checked={settings[name] === value}
              onChange={() => changeSettings({ [name]: value })}
            />
            {icon}
            {label}
          </label>
        ))}
      </div>
      {note && (
        <p className="mt-1.5 text-(length:--ade-s) text-(--ade-muted)">
          {note}
        </p>
      )}
    </fieldset>
  );
}

export function SettingsForm() {
  return (
    <div className="grid gap-4">
      <ChoiceGroup
        name="theme"
        title="화면 테마"
        choices={[
          {
            value: 'system',
            label: '기기 설정',
            icon: <IconSunMoon size={14} aria-hidden />,
          },
          {
            value: 'light',
            label: '밝게',
            icon: <IconSun size={14} aria-hidden />,
          },
          {
            value: 'dark',
            label: '어둡게',
            icon: <IconMoon size={14} aria-hidden />,
          },
        ]}
      />
      <ChoiceGroup
        name="text"
        title="글자 크기"
        choices={[
          { value: '0.93', label: '작게' },
          { value: '1', label: '보통' },
          { value: '1.12', label: '크게' },
          { value: '1.25', label: '더 크게' },
        ]}
      />
      <ChoiceGroup
        name="code"
        title="코드 글자 크기"
        note="코드와 터미널에 적용됩니다"
        choices={[
          { value: '0.9', label: '작게' },
          { value: '1', label: '보통' },
          { value: '1.15', label: '크게' },
          { value: '1.3', label: '더 크게' },
        ]}
      />
    </div>
  );
}
