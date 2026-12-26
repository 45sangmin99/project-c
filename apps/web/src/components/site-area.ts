import {
  IconEdit,
  IconHelpCircle,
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

interface AreaView {
  /** 로고 옆에 붙는 이름. 개인 화면에는 붙이지 않는다. */
  readonly badge: string | null;
  readonly homeHref: string;
  readonly menus: readonly AreaMenu[];
  readonly profileLinks: readonly {
    readonly href: string;
    readonly label: string;
    readonly icon: TablerIcon;
  }[];
}

const GUIDE_LINK = {
  href: '/guide',
  label: '이용 가이드',
  icon: IconHelpCircle,
};

export const AREA_VIEWS: Readonly<Record<SiteArea, AreaView>> = {
  personal: {
    badge: null,
    homeHref: '/',
    menus: [
      { href: '/problems', label: '문제', sections: ['/problems'] },
      { href: '/community', label: '커뮤니티', sections: ['/community'] },
      {
        href: '/activity',
        label: '내 활동',
        sections: ['/activity', '/reports'],
      },
      { href: '/author', label: '문제 출제', sections: ['/author'] },
    ],
    profileLinks: [
      { href: '/activity', label: '내 활동', icon: IconUser },
      { href: '/author', label: '문제 출제', icon: IconEdit },
      GUIDE_LINK,
    ],
  },
  company: {
    badge: '기업',
    homeHref: '/company/exams',
    menus: [
      { href: '/company/exams', label: '시험', sections: ['/company/exams'] },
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
    homeHref: '/operator/grading',
    menus: [
      {
        href: '/operator/reviews',
        label: '문제 승인',
        sections: ['/operator/reviews'],
      },
      {
        href: '/operator/grading',
        label: '채점',
        sections: ['/operator/grading'],
      },
      {
        href: '/operator/agreement',
        label: '일치도',
        sections: ['/operator/agreement'],
      },
      {
        href: '/operator/workspaces',
        label: '작업 공간',
        sections: ['/operator/workspaces'],
      },
    ],
    profileLinks: [GUIDE_LINK],
  },
};
