import { joinClassNames } from '@/lib/class-names';
import type { ReviewNote } from './authored-problem';

interface ReviewNotesProps {
  readonly notes: readonly ReviewNote[];
}

/** 왼쪽에 표시한 원고를, 오른쪽에 같은 번호로 고쳐 달라는 말을 놓는다. */
export function ReviewNotes({ notes }: ReviewNotesProps) {
  return (
    <ol>
      {notes.map((note, index) => (
        <li
          key={note.id}
          className="grid grid-cols-[minmax(0,1fr)_420px] border-t border-line max-lg:grid-cols-1"
        >
          <div className="pt-6 pr-10 pb-[30px] max-lg:pt-[22px] max-lg:pr-0 max-lg:pb-4">
            <p className="text-cell mb-2">{note.place}</p>
            <MarkedText note={note} number={index + 1} />
          </div>
          <div className="grid grid-cols-[22px_minmax(0,1fr)] content-start gap-x-3 border-l border-line pt-6 pb-[30px] pl-8 max-lg:border-l-0 max-lg:pt-0 max-lg:pb-6 max-lg:pl-0">
            <NoteNumber number={index + 1} />
            <div>
              <strong className="title-sub block text-ink">{note.ask}</strong>
              <p className="text-cell mt-1.5 leading-[1.65]">{note.reason}</p>
            </div>
          </div>
        </li>
      ))}
    </ol>
  );
}

interface MarkedTextProps {
  readonly note: ReviewNote;
  readonly number: number;
}

function MarkedText({ note, number }: MarkedTextProps) {
  const isQuote = note.kind === 'quote';
  return (
    <p
      className={joinClassNames(
        'text-ink',
        isQuote
          ? 'text-[1.625rem] leading-[1.42] font-[720] tracking-[-0.04em] text-pretty max-md:text-[1.3125rem]'
          : 'flex flex-wrap items-center gap-x-[18px] gap-y-2 text-[1.125rem] leading-[1.6] font-semibold',
      )}
    >
      {isQuote && '“'}
      {note.parts.map(({ text, isMarked }, index) => {
        const closing = isQuote && index === note.parts.length - 1 && '”';
        return (
          <span key={text}>
            {isMarked ? (
              <mark className="border-b-2 border-retry-ink bg-retry-bg box-decoration-clone px-[3px] py-px text-inherit">
                {text}
              </mark>
            ) : (
              text
            )}
            {closing}
            {isMarked && (
              <>
                {'\u00a0'}
                <NoteNumber number={number} />
              </>
            )}
          </span>
        );
      })}
    </p>
  );
}

interface NoteNumberProps {
  readonly number: number;
}

function NoteNumber({ number }: NoteNumberProps) {
  return (
    <span className="inline-grid size-[22px] place-items-center rounded-control bg-ink align-[3px] text-[0.8125rem] leading-none font-bold tracking-normal text-on-fill tabular-nums">
      {number}
    </span>
  );
}
