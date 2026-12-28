interface MissingTextProps {
  /** 비어 있는 입력의 id. 입력은 aria-describedby로 이 글을 가리킨다. */
  readonly fieldId: string;
  readonly children: string;
}

export function getMissingTextId(fieldId: string): string {
  return `${fieldId}-missing`;
}

export function MissingText({ fieldId, children }: MissingTextProps) {
  return (
    <p
      id={getMissingTextId(fieldId)}
      className="text-cell mt-1.5 text-red-hover"
    >
      {children}
    </p>
  );
}
