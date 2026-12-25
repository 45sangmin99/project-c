import { BrandMark } from '../ui/brand-mark';

interface InviteHeaderProps {
  readonly applicantName: string;
}

/** 지원자가 시험 밖으로 나가지 않도록 메뉴도, 로고의 링크도 두지 않는다. */
export function InviteHeader({ applicantName }: InviteHeaderProps) {
  return (
    <header className="border-b border-line bg-surface">
      <div className="container flex min-h-16 items-center justify-between gap-4">
        <span className="label-brand inline-flex items-center gap-[9px] text-[1.375rem] whitespace-nowrap text-(--brand-ink)">
          <BrandMark />
          AI 백준
        </span>
        <span className="text-cell font-semibold text-ink">
          {applicantName}
        </span>
      </div>
    </header>
  );
}
