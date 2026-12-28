import {
  IconArrowRight,
  IconArrowUpRight,
  IconCalendarEvent,
  IconClock,
  IconListCheck,
  IconDeviceLaptop,
  IconFileDescription,
} from '@tabler/icons-react';
import Link from 'next/link';
import { Icon } from '@/components/ui/icon';
import type { HiringPost } from './hiring-posts';
import styles from './hiring-guide.module.css';

type Theme = NonNullable<HiringPost['banner']>['theme'];
interface Guide {
  stage: string;
  evaluation: string;
  tools?: string;
  timeLimit?: string;
  assignment?: string;
  practice: {
    source: string;
    title: string;
    task: string;
    path: string;
    action: string;
  };
  sources: { label: string; url: string }[];
}

const GUIDES: Record<Theme, Guide> = {
  musinsa: {
    stage: '1차 AI Test(1월 중순) → 2차 AI Test(1월 말) → 대면 면접(2월 중순)',
    evaluation: 'AI 에이전트 활용 · 문제 정의 · 결과물 · 검증 과정',
    practice: {
      source: '무신사 1기 · 2차 기출 · 180분',
      title: '대학교 수강신청 시스템',
      task: '잔여석 1개에 100명 동시 신청 시 1명만 등록',
      path: 'musinsa',
      action: '1기 기출 풀기',
    },
    sources: [
      {
        label: '1기 시험 안내 · 허용 도구',
        url: 'https://github.com/musinsatech/2026-musinsa-rookie',
      },
      {
        label: '1기 응시 후기 · NHJ.log',
        url: 'https://hyeongjin.me/posts/musinsa-rookie-2/',
      },
    ],
  },
  srun: {
    stage: '서류·포트폴리오 → 실무 테스트 → 인터뷰',
    evaluation: '디자인 의도 · AI 활용 방식 · 구현 완성도 · 작업 우선순위',
    practice: {
      source: '유사 과제 · ShopOS 공개 문제',
      title: 'Figma 디자인을 웹 화면으로 구현하기',
      task: 'Figma 기반 웹 화면과 재사용 컴포넌트 구현',
      path: 'shopos-figma-production',
      action: '유사 과제 풀기',
    },
    sources: [
      {
        label: 'ShopOS 과제 원문',
        url: 'https://github.com/shop-OS/beat-claude-shopos-design/blob/2e4e430836100c35caa29de57ad23beb69610400/challenges/design-engineer-003/brief.md',
      },
    ],
  },
  upstage: {
    stage:
      '서류·사전 과제 → 기술·협업 인터뷰 → 컬처 인터뷰(바이브 코딩) → 최종 인터뷰',
    assignment: 'Upstage Studio 개선안 1건 · 영어 영상 3분 이내',
    evaluation: '개선안의 실행 가능성 · 우선순위 선정 근거',
    practice: {
      source: 'PM 과제 연습 · Mirantus 공개 문제',
      title: '안과 검진 고객의 재방문율 개선',
      task: '첫 검진 이후 고객 여정 분석 및 개선안 제안',
      path: 'mirantus-pm',
      action: 'PM 과제 풀기',
    },
    sources: [
      {
        label: 'Mirantus 과제 원문',
        url: 'https://github.com/Mirantus-Health/product-case-study/blob/c3ae2d5d25c27d7bd29e3815b8671bdab9671704/README.md',
      },
    ],
  },
};

export function HiringGuide({
  post,
  theme,
}: {
  readonly post: HiringPost;
  readonly theme: Theme;
}) {
  const guide = GUIDES[theme];
  const { practice } = guide;
  const rows = [
    { icon: IconCalendarEvent, title: '진행 순서', body: guide.stage },
    ...(guide.assignment
      ? [
          {
            icon: IconFileDescription,
            title: '사전 과제',
            body: guide.assignment,
          },
        ]
      : []),
    {
      icon: IconListCheck,
      title: theme === 'upstage' ? '사전 과제 평가' : '평가 기준',
      body: guide.evaluation,
    },
    { icon: IconDeviceLaptop, title: '시험 도구', body: guide.tools ?? '-' },
    { icon: IconClock, title: '제한 시간', body: guide.timeLimit ?? '-' },
  ];
  return (
    <section
      className={styles.guide}
      data-theme={theme}
      aria-labelledby="guide-heading"
    >
      <div className={styles.heading}>
        <h2 id="guide-heading">
          {post.company} {theme === 'musinsa' ? '루키 2기 ' : ''}전형 분석
        </h2>
        <a href={post.url} target="_blank" rel="noopener noreferrer">
          공고 원문 <Icon icon={IconArrowUpRight} size={16} />
        </a>
      </div>
      <div className={styles.layout}>
        <div>
          <dl>
            {rows.map((row) => (
              <div className={styles.row} key={row.title}>
                <dt>
                  <Icon icon={row.icon} size={19} />
                  {row.title}
                </dt>
                <dd>{row.body}</dd>
              </div>
            ))}
          </dl>
          <div className={styles.sources}>
            {guide.sources.map((source) => (
              <a
                key={source.url}
                href={source.url}
                target="_blank"
                rel="noopener noreferrer"
              >
                {source.label} <Icon icon={IconArrowUpRight} size={15} />
              </a>
            ))}
          </div>
        </div>
        <Link className={styles.practice} href={'/problems/' + practice.path}>
          <span className={styles.source}>
            <Icon icon={IconFileDescription} size={18} />
            {practice.source}
          </span>
          <h3>{practice.title}</h3>
          <p>{practice.task}</p>
          <span className={styles.action}>
            {practice.action}
            <Icon icon={IconArrowRight} />
          </span>
        </Link>
      </div>
    </section>
  );
}
