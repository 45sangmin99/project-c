import { motion } from 'motion/react';
import { ArrowLeft, Check, Paperclip } from 'lucide-react';
import { PaperIcon } from './window-ui';
import { FILES, MATERIALS, type FileId } from './task';

export type MaterialId = (typeof MATERIALS)[number];

interface MaterialsProps {
  readonly attached: readonly FileId[];
  readonly current: MaterialId | null;
  readonly onSelect: (file: MaterialId | null) => void;
  readonly onAttach: (file: FileId) => void;
  readonly onDrag: (file: FileId | null) => void;
}
export function Materials({
  current,
  attached,
  onSelect,
  onAttach,
  onDrag,
}: MaterialsProps) {
  if (current) {
    const file = FILES[current];
    return (
      <div className="min-h-0 flex-1 overflow-auto">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
          <button
            className="yl-subtle label-button flex items-center gap-1 p-2"
            onClick={() => onSelect(null)}
          >
            <ArrowLeft size={16} />
            파일 목록
          </button>
          <button
            className="yl-subtle label-button flex items-center gap-1 p-2 text-blue-hover"
            onClick={() => onAttach(current)}
          >
            <Paperclip size={16} />
            RAON에 첨부
          </button>
        </div>
        <article className="px-5 pb-5">
          <h2 className="yl-file-toolbar label-field flex items-center gap-2">
            <PaperIcon />
            {file.name}
          </h2>
          <FileContents id={current} />
        </article>
      </div>
    );
  }
  return (
    <motion.div
      layout="position"
      className="yl-file-list min-h-0 flex-1 overflow-y-auto"
    >
      <FileColumns />
      {MATERIALS.map((id) => (
        <div
          key={id}
          className="yl-row flex items-center"
          data-attached={attached.includes(id)}
        >
          <button
            data-target={id}
            className="flex min-w-0 flex-1 items-center gap-2 px-2 text-left"
            draggable
            onDragStart={(event) => {
              event.dataTransfer.setData('text/plain', FILES[id].name);
              event.dataTransfer.effectAllowed = 'copy';
              onDrag(id);
            }}
            onDragEnd={() => onDrag(null)}
            onClick={() => onSelect(id)}
          >
            <PaperIcon />
            <span className="label-field">{FILES[id].name}</span>
            <span className="yl-owner text-caption ml-auto shrink-0 text-muted">
              {FILES[id].owner}
            </span>
          </button>
          <button
            className="yl-subtle grid size-control place-items-center text-blue-hover"
            aria-label={
              FILES[id].name +
              (attached.includes(id) ? ' RAON에 첨부됨' : ' RAON에 첨부')
            }
            title={attached.includes(id) ? 'RAON에 첨부됨' : 'RAON에 첨부'}
            onClick={() => onAttach(id)}
          >
            {attached.includes(id) ? (
              <Check size={18} className="text-pass-ink" />
            ) : (
              <Paperclip size={16} />
            )}
          </button>
        </div>
      ))}
    </motion.div>
  );
}

export function FileColumns() {
  return (
    <div className="yl-file-columns text-caption flex items-center justify-between text-body">
      <span>이름</span>
      <span className="yl-owner">공유한 팀</span>
    </div>
  );
}

export function FileContents({
  id,
  highlight,
}: {
  readonly id: MaterialId;
  readonly highlight?: { readonly text: string; readonly lit: boolean };
}) {
  const [title, ...lines] = FILES[id].text.split('\n').filter(Boolean);
  return (
    <div className="yl-document mt-6 space-y-4">
      <h3 className="title-section">{title}</h3>
      {lines.map((line) => {
        const separator = line.indexOf('  ');
        if (separator < 0) {
          return (
            <p key={line} className="text-body">
              {line}
            </p>
          );
        }
        const label = line.slice(0, separator);
        const value = line.slice(separator + 2);
        return (
          <p key={line}>
            <strong className="mr-3 text-body">{label}</strong>
            {highlight && value.startsWith(highlight.text) ? (
              <>
                <mark data-lit={highlight.lit}>{highlight.text}</mark>
                {value.slice(highlight.text.length)}
              </>
            ) : (
              value
            )}
          </p>
        );
      })}
    </div>
  );
}
