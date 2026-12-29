import { FileCheck2, Paperclip, Undo2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { FILES } from './task';

interface EditorProps {
  readonly draft: string;
  readonly canUndo: boolean;
  readonly onUndo: () => void;
  readonly onChange: (value: string) => void;
  readonly onReview: () => void;
  readonly onAttach: () => void;
}

export function Editor({
  draft,
  canUndo,
  onUndo,
  onChange,
  onReview,
  onAttach,
}: EditorProps) {
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-wrap items-center justify-between gap-1 px-4 py-2">
        <h2 className="label-field">{FILES.draft.name}</h2>
        {canUndo && (
          <button
            className="yl-subtle text-caption flex items-center gap-1 p-2"
            onClick={onUndo}
          >
            <Undo2 size={16} />
            적용 취소
          </button>
        )}
      </div>
      <textarea
        aria-label="공지문 작성"
        placeholder="고객에게 보낼 공지를 작성하세요."
        className="yl-input text-reading min-h-0 w-full flex-1 resize-none px-4 py-3"
        maxLength={4000}
        value={draft}
        onChange={(event) => onChange(event.target.value)}
      />
      <div className="flex flex-wrap items-center justify-end gap-2 border-0 border-t border-solid border-line px-4 py-3">
        <span
          className={`text-caption mr-auto tabular-nums ${[...draft].length > 120 ? 'text-retry-ink' : 'text-muted'}`}
        >
          {[...draft].length} / 120자
        </span>
        <button
          className="yl-subtle label-button flex items-center gap-1 p-2"
          onClick={onAttach}
          disabled={!draft.trim()}
        >
          <Paperclip size={16} />
          AI에 첨부
        </button>
        <button
          className="yl-primary label-button px-3 py-2"
          onClick={onReview}
        >
          제출 검토
        </button>
      </div>
    </div>
  );
}

interface ReviewProps {
  readonly draft: string;
  readonly open: boolean;
  readonly onClose: () => void;
  readonly onEdit: () => void;
  readonly onSubmit: () => void;
}

export function Review({
  draft,
  open,
  onClose,
  onEdit,
  onSubmit,
}: ReviewProps) {
  const ready = !!draft.trim();
  return (
    <Dialog title="제출할 공지문" isOpen={open} onClose={onClose}>
      <div className="yl-review mb-5 rounded-panel bg-soft p-4">
        <div className="mb-3 flex items-center gap-2">
          <FileCheck2
            className={ready ? 'text-blue-hover' : 'text-muted'}
            size={18}
          />
          <strong>{FILES.draft.name}</strong>
          <span className="text-caption ml-auto tabular-nums">
            {[...draft].length}자
          </span>
        </div>
        <p className="text-reading max-h-40 overflow-auto whitespace-pre-wrap">
          {ready
            ? draft
            : '아직 내용이 없습니다. 공지문을 작성하거나 RAON 답변을 적용하세요.'}
        </p>
      </div>
      <div className="flex flex-wrap justify-end gap-2">
        <Button onClick={onEdit}>{ready ? '수정하기' : '공지문 작성'}</Button>
        <Button variant="primary" disabled={!ready} onClick={onSubmit}>
          제출하기
        </Button>
      </div>
    </Dialog>
  );
}
