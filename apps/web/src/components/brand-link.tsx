import Link from 'next/link';
import { AREA_VIEWS, type SiteArea } from './site-area';
import { BrandMark } from './ui/brand-mark';

interface BrandLinkProps {
  readonly area?: SiteArea;
}

export function BrandLink({ area = 'personal' }: BrandLinkProps) {
  const { badge, homeHref } = AREA_VIEWS[area];
  return (
    <Link
      href={homeHref}
      className="label-brand inline-flex items-center gap-[9px] whitespace-nowrap text-(--brand-ink)"
    >
      <BrandMark />
      AI 백준
      {badge && (
        <span className="border-s border-divider ps-2.5 text-[0.9375rem] font-semibold tracking-[-0.02em] text-body">
          {badge}
        </span>
      )}
    </Link>
  );
}
