import Link from 'next/link';
import { AREA_VIEWS, type SiteArea } from './site-area';
import { BrandWordmark } from './ui/brand-mark';

interface BrandLinkProps {
  readonly area?: SiteArea;
}

export function BrandLink({ area }: BrandLinkProps) {
  // 로그인·응시 준비 화면의 BrandBar는 영역이 없어 기존 첫 화면으로 돌아간다.
  const badge = area ? AREA_VIEWS[area].badge : null;
  return (
    <Link
      href={area ? '/home' : '/'}
      title={area ? '내 홈으로 이동' : undefined}
      className="label-brand inline-flex items-center gap-[9px] whitespace-nowrap text-(--brand-ink)"
    >
      <BrandWordmark />
      {badge && (
        <span className="border-s border-divider ps-2.5 text-[0.9375rem] font-semibold tracking-[-0.02em] text-body">
          {badge}
        </span>
      )}
    </Link>
  );
}
