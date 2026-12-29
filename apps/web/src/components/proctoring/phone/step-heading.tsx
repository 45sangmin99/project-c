const STEPS = ['id-card', 'desk', 'surroundings', 'placement'] as const;
export type PhoneStepName = (typeof STEPS)[number];

const STEP_LABELS: Readonly<Record<PhoneStepName, string>> = {
  'id-card': '신분증',
  desk: '책상',
  surroundings: '주변',
  placement: '옆모습',
};

interface StepHeadingProps {
  readonly step: PhoneStepName;
  readonly children: string;
}

/** 휴대폰에서 할 일 가운데 몇 번째인지와 제목 */
export function StepHeading({ step, children }: StepHeadingProps) {
  return (
    <>
      <p className="text-cell text-muted tabular-nums">
        {STEPS.length}단계 중 {STEPS.indexOf(step) + 1}단계 ·{' '}
        {STEP_LABELS[step]}
      </p>
      <h1 className="title-page">{children}</h1>
    </>
  );
}
