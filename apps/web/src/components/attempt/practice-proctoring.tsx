import type { ReactNode } from 'react';
import { Button } from '../ui/button';

/**
 * 감독의 범위
 * - computer: 화면과 웹캠만 연결한다. 연습에서만 고를 수 있다
 * - phone: 휴대폰, 신분증, 책상까지 기업 시험과 똑같이 한다
 */
export type ProctoringScope = 'off' | 'computer' | 'phone';

interface PracticeProctoringProps {
  readonly scope: ProctoringScope;
  readonly onChange: (scope: ProctoringScope) => void;
}

/** 연습에서는 고른 사람만 감독을 켜고, 시작한 뒤에는 바꿀 수 없다. */
export function PracticeProctoring({
  scope,
  onChange,
}: PracticeProctoringProps) {
  return (
    <section
      aria-labelledby="practice-proctoring"
      className="mt-12 border-t border-line pt-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-3">
        <h2 id="practice-proctoring" className="title-sub">
          {TITLES[scope]}
        </h2>
        {scope !== 'off' && (
          <Button onClick={() => onChange('off')}>감독 끄기</Button>
        )}
      </div>
      <p className="text-chat mt-2 max-w-[560px]">
        영상과 사진은 저장하지 않습니다. 각 단계는 건너뛸 수 있습니다.
      </p>
      {scope !== 'phone' && (
        <ul className="mt-3 divide-y divide-line-row">
          {scope === 'off' && (
            <Choice
              name="컴퓨터만"
              button="컴퓨터만 켜기"
              onChoose={() => onChange('computer')}
            >
              창을 벗어나거나 얼굴이 보이지 않으면 알려 드립니다.
            </Choice>
          )}
          <Choice
            name="휴대폰까지 실전처럼"
            button="휴대폰까지 켜기"
            onChoose={() => onChange('phone')}
          >
            신분증, 책상, 주변을 찍고 휴대폰을 옆에 세우는 것까지 해 봅니다.
          </Choice>
        </ul>
      )}
    </section>
  );
}

const TITLES: Readonly<Record<ProctoringScope, string>> = {
  off: '감독을 켜고 연습할 수 있어요',
  computer: '컴퓨터만 켜고 연습하고 있어요',
  phone: '휴대폰까지 실전처럼 연습하고 있어요',
};

interface ChoiceProps {
  readonly name: string;
  readonly button: string;
  readonly onChoose: () => void;
  readonly children: ReactNode;
}

function Choice({ name, button, onChoose, children }: ChoiceProps) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2.5 py-3.5">
      <div className="min-w-0 flex-[1_1_300px]">
        <h3 className="font-semibold text-ink">{name}</h3>
        <p className="text-chat">{children}</p>
      </div>
      <Button onClick={onChoose}>{button}</Button>
    </li>
  );
}
