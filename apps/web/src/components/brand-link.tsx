'use client';

import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import horus from '@/app/(site)/sphinx-horus.svg';
import { AREA_VIEWS, type SiteArea } from './site-area';
import { BrandMark } from './ui/brand-mark';

interface BrandLinkProps {
  readonly area?: SiteArea;
}

export function BrandLink({ area = 'personal' }: BrandLinkProps) {
  const { badge, homeHref } = AREA_VIEWS[area];
  const isLanding = usePathname() === '/';
  return (
    <Link
      href={homeHref}
      className="label-brand inline-flex items-center gap-[9px] whitespace-nowrap text-(--brand-ink)"
    >
      {isLanding ? (
        <>
          <Image src={horus} width={39} height={32} alt="" unoptimized />
          <span className="font-[family-name:Georgia,'Times_New_Roman',serif] text-[1.75rem] leading-none font-bold">
            Sphinx
          </span>
        </>
      ) : (
        <>
          <BrandMark />
          AI 백준
        </>
      )}
      {badge && (
        <span className="border-s border-divider ps-2.5 text-[0.9375rem] font-semibold tracking-[-0.02em] text-body">
          {badge}
        </span>
      )}
    </Link>
  );
}
