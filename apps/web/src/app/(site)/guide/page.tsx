import {
  IconArrowRight,
  IconChartBar,
  IconEdit,
  IconListSearch,
  IconMessages,
  IconPlugConnected,
} from '@tabler/icons-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Icon } from '@/components/ui/icon';

export const metadata: Metadata = { title: '이용 가이드' };

const GUIDES = [
  {
    title: '문제 고르기',
    icon: IconListSearch,
    href: '/problems',
    description:
      '직무나 제한 시간으로 문제를 찾아보세요. 시작하기 전에 고객의 요청과 받은 자료, 제출할 파일을 확인하세요.',
  },
  {
    title: 'AI 도구 연결하기',
    icon: IconPlugConnected,
    href: '/connections',
    description:
      '개인 작업 환경이 배정됐다면 사용할 도구의 계정 연결을 누르고 터미널 안내를 따라 로그인하세요.',
  },
  {
    title: '풀이와 결과 확인하기',
    icon: IconChartBar,
    href: '/activity',
    description:
      '작업 공간에서 결과물을 검토한 뒤 제출하세요. 내 활동에서 풀던 문제를 이어서 풀거나 완료한 응시의 리포트를 열 수 있어요.',
  },
  {
    title: '커뮤니티 이용하기',
    icon: IconMessages,
    href: '/community',
    description:
      '관련 문제를 선택해 글을 찾거나 글쓰기를 눌러 질문과 풀이를 남겨 보세요. 숨은 조건이 포함된 글은 문제를 제출한 뒤에 열립니다.',
  },
  {
    title: '문제 출제하기',
    icon: IconEdit,
    href: '/author',
    description:
      '새 문제 만들기에서 의뢰 내용과 조건, 자료를 작성하세요. 확인하기로 빠진 항목을 점검한 뒤 공개를 신청하세요.',
  },
];

export default function GuidePage() {
  return (
    <main className="personal-page container pt-10 pb-18 max-md:pt-8">
      <h1 className="sphinx-title">이용 가이드</h1>
      <p className="sphinx-lede">
        궁금한 항목을 선택하면 해당 화면으로 이동해요.
      </p>
      <ul className="mt-9 divide-y divide-line border-y border-line max-md:mt-6">
        {GUIDES.map(({ title, icon, href, description }) => (
          <li key={href}>
            <Link
              href={href}
              className="group grid grid-cols-[280px_1fr_auto] items-center gap-x-8 gap-y-3 px-4 py-6 hover:bg-row-hover max-lg:grid-cols-[1fr_auto] max-md:px-0"
            >
              <h2 className="title-panel flex items-center gap-3 group-hover:text-blue-hover">
                <span className="grid size-10 place-items-center rounded-control bg-soft">
                  <Icon icon={icon} size={21} />
                </span>
                {title}
              </h2>
              <p className="text-reading max-lg:col-span-full max-lg:row-start-2">
                {description}
              </p>
              <Icon
                icon={IconArrowRight}
                size={20}
                className="text-muted group-hover:text-blue-hover"
              />
            </Link>
          </li>
        ))}
      </ul>
    </main>
  );
}
