import {
  IconEdit,
  IconHelpCircle,
  IconHome,
  IconUser,
  type Icon as TablerIcon,
} from '@tabler/icons-react';

export type SiteArea = 'personal' | 'company' | 'operator';

interface AreaMenu {
  readonly href: string;
  readonly label: string;
  /** 이 경로로 시작하는 화면에서 현재 메뉴로 표시한다. */
  readonly sections: readonly string[];
}

export interface ProfileLink {
  readonly href: string;
  readonly label: string;
  readonly icon: TablerIcon;
  readonly sections?: readonly string[];
}

interface AreaView {
  /** 로고 옆에 붙는 이름. 개인 화면에는 붙이지 않는다. */
  readonly badge: string | null;
  readonly menus: readonly AreaMenu[];
  readonly profileLinks: readonly ProfileLink[];
}

export function isSectionActive(
  pathname: string,
  sections: readonly string[],
): boolean {
  return sections.some(
    (section) => pathname === section || pathname.startsWith(`${section}/`),
  );
}

const GUIDE_LINK: ProfileLink = {
  href: '/guide',
  label: '이용 가이드',
  icon: IconHelpCircle,
  sections: ['/guide'],
};

export const AREA_VIEWS: Readonly<Record<SiteArea, AreaView>> = {
  personal: {
    badge: null,
    menus: [
      { href: '/home', label: '내 홈', sections: ['/home'] },
      { href: '/problems', label: '문제', sections: ['/problems'] },
      { href: '/community', label: '커뮤니티', sections: ['/community'] },
    ],
    profileLinks: [
      {
        href: '/activity',
        label: '내 활동',
        icon: IconUser,
        sections: ['/activity', '/reports'],
      },
      {
        href: '/author',
        label: '문제 출제',
        icon: IconEdit,
        sections: ['/author'],
      },
      GUIDE_LINK,
    ],
  },
  company: {
    badge: '기업',
    menus: [
      {
        href: '/company/hiring',
        label: '채용 관리',
        sections: ['/company/hiring'],
      },
      {
        href: '/company/exams',
        label: '평가 기록',
        sections: ['/company/exams'],
      },
      {
        href: '/company/members',
        label: '구성원',
        sections: ['/company/members'],
      },
    ],
    profileLinks: [GUIDE_LINK],
  },
  operator: {
    badge: '운영',
    menus: [
      {
        href: '/operator/overview',
        label: '현황',
        sections: ['/operator/overview'],
      },
      {
        href: '/operator/members',
        label: '회원',
        sections: ['/operator/members'],
      },
      {
        href: '/operator/organizations',
        label: '기업',
        sections: ['/operator/organizations'],
      },
      {
        href: '/operator/reviews',
        label: '문제 승인',
        sections: ['/operator/reviews'],
      },
      {
        href: '/operator/generation',
        label: '문제 생성',
        sections: ['/operator/generation'],
      },
    ],
    profileLinks: [{ href: '/home', label: '내 홈', icon: IconHome }],
  },
};
