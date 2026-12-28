interface FieldErrorProps {
  /** 입력 칸의 aria-describedby에 넣는 id */
  readonly id: string;
  readonly children?: string;
}

export function FieldError({ id, children }: FieldErrorProps) {
  return (
    <p id={id} className="text-cell mt-[7px] text-(--chat-error) empty:hidden">
      {children}
    </p>
  );
}
