interface FieldNoteProps {
  readonly children: string;
}

/** 운영자가 이 항목에 고쳐 달라고 적은 것 */
export function FieldNote({ children }: FieldNoteProps) {
  return (
    <p className="text-cell mt-2 border-s-2 border-(--accent) bg-(--accent-soft) px-3 py-2 leading-[1.65] whitespace-pre-line text-ink">
      <strong className="font-semibold">운영자가 고쳐 달라고 한 것</strong>
      <br />
      {children}
    </p>
  );
}
