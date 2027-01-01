import { useMemo } from 'react';
import { CodeText } from './code-text';
import { languageOf } from './highlight';
import { joinClasses } from './join-classes';
import { compareLines, createHunks, splitLines } from './line-diff';

interface DiffViewProps {
  readonly path: string;
  readonly before: string;
  readonly after: string;
}

/** 바뀐 줄과 그 앞뒤 세 줄 */
export function DiffView({ path, before, after }: DiffViewProps) {
  const hunks = useMemo(
    () => createHunks(compareLines(splitLines(before), splitLines(after))),
    [before, after],
  );
  if (!hunks.length) {
    return (
      <p className="p-4 font-sans text-(length:--ade-m) text-(--ade-muted)">
        바뀐 줄이 없습니다
      </p>
    );
  }
  return (
    <div className="min-w-max pb-3 font-mono text-(length:--ade-mono) leading-(--ade-mono-line) tracking-normal">
      {hunks.map((hunk) => (
        <div key={hunk.start}>
          <p className="my-1 bg-(--ade-raise) px-4 py-0.5 text-(--ade-muted)">
            {hunk.start}번째 줄부터
          </p>
          {hunk.lines.map((line, index) => (
            <div
              key={index}
              className={joinClasses(
                'grid grid-cols-[2.75rem_2.75rem_1.5rem_1fr] pr-6 whitespace-pre',
                line.kind === 'added' &&
                  'bg-[color-mix(in_srgb,var(--ade-add)_12%,transparent)]',
                line.kind === 'removed' &&
                  'bg-[color-mix(in_srgb,var(--ade-del)_12%,transparent)]',
              )}
            >
              <span className="pr-2.5 text-right text-(--ade-muted) opacity-75 select-none">
                {line.before}
              </span>
              <span className="pr-2.5 text-right text-(--ade-muted) opacity-75 select-none">
                {line.after}
              </span>
              <span
                className={joinClasses(
                  'text-center select-none',
                  line.kind === 'added' && 'text-(--ade-add)',
                  line.kind === 'removed' && 'text-(--ade-del)',
                )}
              >
                {line.kind === 'added'
                  ? '+'
                  : line.kind === 'removed'
                    ? '−'
                    : ' '}
              </span>
              <span>
                <CodeText text={line.text} language={languageOf(path)} />
              </span>
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

/** 더한 줄과 뺀 줄의 수 */
export function ChangeCount({
  added = 0,
  removed = 0,
}: {
  readonly added?: number;
  readonly removed?: number;
}) {
  return (
    <span className="shrink-0 tabular-nums">
      <span className="text-(--ade-add)">+{added}</span>{' '}
      <span className="text-(--ade-del)">−{removed}</span>
    </span>
  );
}
