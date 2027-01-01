import {
  IconArrowRight,
  IconChartBar,
  IconEdit,
  IconListSearch,
  IconMessages,
  IconPlugConnected,
} from '@tabler/icons-react';
import { SITE_GUIDES } from '@project-c/contracts/site-guide';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Icon } from '@/components/ui/icon';

export const metadata: Metadata = { title: '이용 가이드' };

const ICONS = {
  problems: IconListSearch,
  connections: IconPlugConnected,
  activity: IconChartBar,
  community: IconMessages,
  author: IconEdit,
} as const;

export default function GuidePage() {
  return (
    <main className="personal-page container pt-10 pb-18 max-md:pt-8">
      <h1 className="sphinx-title">이용 가이드</h1>
      <p className="sphinx-lede">
        궁금한 항목을 선택하면 해당 화면으로 이동해요.
      </p>
      <ul className="mt-9 divide-y divide-line overflow-hidden rounded-panel border border-line bg-surface shadow-(--panel-shadow) max-md:mt-6">
        {SITE_GUIDES.map(({ page, title, href, description }) => (
          <li key={href}>
            <Link
              href={href}
              className="group grid grid-cols-[280px_1fr_auto] items-center gap-x-8 gap-y-3 px-6 py-6 transition-colors hover:bg-(--paper) focus-visible:-outline-offset-4 max-lg:grid-cols-[1fr_auto] max-md:p-5"
            >
              <h2 className="title-panel flex items-center gap-3 group-hover:text-blue-hover">
                <span className="grid size-10 place-items-center rounded-control bg-(--accent-soft) text-(--accent-ink) transition-colors group-hover:bg-(--marker)">
                  <Icon icon={ICONS[page]} size={21} />
                </span>
                {title}
              </h2>
              <p className="text-reading text-muted max-lg:col-span-full max-lg:row-start-2">
                {description}
              </p>
              <Icon
                icon={IconArrowRight}
                size={20}
                className="text-green group-hover:text-(--accent-ink)"
              />
            </Link>
          </li>
        ))}
      </ul>
    </main>
  );
}
