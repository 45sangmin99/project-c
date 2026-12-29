import s from './candidate-review.module.css';

export function ReviewTabs({
  stage,
  hasResult,
  ai,
  select,
}: {
  stage: string;
  hasResult: boolean;
  ai: boolean;
  select: (ai: boolean) => void;
}) {
  const tabs =
    stage === 'AI 평가' ? [true, false] : hasResult ? [false, true] : [false];
  return (
    <div className={s.tabs}>
      {tabs.map((value) => (
        <button
          type="button"
          key={String(value)}
          aria-pressed={ai === value}
          onClick={() => select(value)}
        >
          {value ? 'AI 평가' : '지원서'}
        </button>
      ))}
    </div>
  );
}
