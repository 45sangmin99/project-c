import { useLayoutEffect, useRef } from 'react';
import { ChevronDown, FileText, Pin, X } from 'lucide-react';

export interface ProblemBrief {
  readonly title: string;
  readonly client: string;
  readonly request: string;
  readonly sections?: readonly {
    readonly title: string;
    readonly intro?: string;
    readonly items: readonly string[];
  }[];
}

interface ProblemPanelProps {
  readonly id: string;
  readonly problem: ProblemBrief;
  readonly compact: boolean;
  readonly open: boolean;
  readonly onClose: () => void;
  readonly onProblem: () => void;
}

export function ProblemPanel({
  id,
  problem,
  compact,
  open,
  onClose,
  onProblem,
}: ProblemPanelProps) {
  const panelRef = useRef<HTMLElement>(null);
  // 열었을 때만 지문을 앞으로 보여 주고, 작업을 재개하면 다시 바탕화면에 둔다.
  useLayoutEffect(() => {
    if (open) {
      panelRef.current?.focus({ preventScroll: true });
    }
  }, [open]);

  return (
    <aside
      id={id}
      ref={panelRef}
      hidden={!open}
      aria-label="문제 상황"
      tabIndex={-1}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          onClose();
        }
      }}
      className={
        'absolute bottom-0 min-h-0 flex-col focus:outline-none focus-within:z-10 overflow-hidden rounded-window border border-white/80 bg-soft/95 shadow-window backdrop-blur-xl ' +
        (open ? 'flex ' : 'hidden ') +
        (compact
          ? 'inset-x-1.5 top-2 z-10'
          : 'top-3 left-page-margin w-2/5 max-w-96')
      }
    >
      <div className="flex min-h-control-lg shrink-0 items-center justify-between border-b border-line px-4">
        <h2 className="label-button flex items-center gap-2">
          <Pin size={16} aria-hidden />
          문제 상황
        </h2>
        <button
          type="button"
          aria-label="문제 상황 닫기"
          className="grid size-icon-button place-items-center rounded-round hover:bg-ink/5"
          onClick={onClose}
        >
          <X size={18} aria-hidden />
        </button>
      </div>
      <div className="min-h-0 overflow-y-auto overscroll-contain p-3 break-keep wrap-anywhere">
        <div className="px-2 pt-1 pb-5">
          <p className="text-caption font-semibold text-blue-hover">
            {problem.client}
          </p>
          <h3 className="title-sub mt-1">{problem.title}</h3>
          <p className="text-cell mt-2 whitespace-pre-line text-body">
            {problem.request}
          </p>
        </div>
        <div className="grid gap-2">
          {problem.sections?.map((section, index) => (
            <details
              key={index + section.title}
              open={index === 0}
              className="group rounded-panel border border-line bg-surface"
            >
              <summary className="flex min-h-control-lg cursor-pointer list-none items-center gap-3 rounded-panel px-4 py-3 hover:bg-row-hover [&::-webkit-details-marker]:hidden">
                <span
                  aria-hidden
                  className="text-caption font-semibold text-blue-hover tabular-nums"
                >
                  {String(index + 1).padStart(2, '0')}
                </span>
                <span className="text-cell font-semibold">{section.title}</span>
                <ChevronDown
                  size={16}
                  aria-hidden
                  className="ml-auto shrink-0 text-muted group-open:rotate-180 motion-safe:transition-transform"
                />
              </summary>
              <div className="text-cell mx-4 grid gap-3 border-t border-line-row pt-3 pb-4 whitespace-pre-wrap text-body">
                {section.intro && <p>{section.intro}</p>}
                {section.items.map((item, i) => (
                  <p key={i}>{item}</p>
                ))}
              </div>
            </details>
          ))}
        </div>
        <button
          type="button"
          className="label-button mt-3 flex min-h-control w-full items-center justify-center gap-2 rounded-panel text-blue-hover hover:bg-blue-bg"
          onClick={onProblem}
        >
          <FileText size={16} aria-hidden />
          문제 설명 열기
        </button>
      </div>
    </aside>
  );
}
