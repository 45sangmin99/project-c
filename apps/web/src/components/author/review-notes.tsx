import type { ReviewNote } from '@project-c/contracts';

interface ReviewNotesProps {
  readonly notes: readonly ReviewNote[];
}

/** 왼쪽에 돌려보낼 때의 원고를, 오른쪽에 고쳐 달라는 말을 놓는다. */
export function ReviewNotes({ notes }: ReviewNotesProps) {
  return (
    <ol>
      {notes.map(({ place, label, text, ask }, index) => (
        <li
          key={place}
          className="grid grid-cols-[minmax(0,1fr)_minmax(320px,36%)] border-t border-line max-lg:grid-cols-1"
        >
          <div className="py-6 pr-8 max-lg:pt-[22px] max-lg:pr-0 max-lg:pb-4">
            <p className="text-cell mb-2">{label}</p>
            <p className="text-[1.125rem] leading-[1.6] font-semibold text-pretty whitespace-pre-line text-ink">
              {text}
            </p>
          </div>
          <div className="grid grid-cols-[22px_minmax(0,1fr)] content-start gap-x-3 py-6 pl-5 max-lg:pt-0 max-lg:pb-6 max-lg:pl-0">
            <span className="inline-grid size-[22px] place-items-center rounded-small bg-(--accent-ink) text-[0.8125rem] leading-none font-bold tracking-normal text-on-fill tabular-nums">
              {index + 1}
            </span>
            <p className="leading-[1.65] font-semibold whitespace-pre-line text-ink">
              {ask}
            </p>
          </div>
        </li>
      ))}
    </ol>
  );
}
