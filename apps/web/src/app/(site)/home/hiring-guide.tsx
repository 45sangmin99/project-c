import {
  IconArrowRight,
  IconCalendarEvent,
  IconClock,
  IconListCheck,
  IconDeviceLaptop,
  IconFileDescription,
} from '@tabler/icons-react';
import { PracticeLink } from '@/components/solver/practice/practice-links';
import { Icon } from '@/components/ui/icon';
import type { HiringPost } from '@project-c/contracts/hiring-posts';
import styles from './hiring-guide.module.css';

type Theme = NonNullable<HiringPost['banner']>['theme'];
interface Guide {
  stage: string;
  evaluation: string;
  tools?: string;
  timeLimit?: string;
  assignment?: string;
  practice?: {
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
    stage:
      '서류 → 1차 AI Test(1월 중순) → 2차 AI Test(1월 말) → 대면 면접(2월 중순) → 최종 발표(2월 말)',
    evaluation: '실제 제품 문제 정의 · 가설 설정 · AI 에이전트로 구현 및 검증',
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
        label: '1기 2차 응시 후기 모아보기',
        url: '/problems/musinsa#reviews',
      },
    ],
  },
  srun: {
    stage: '서류·포트폴리오 → 실무 테스트 → 인터뷰',
    evaluation: '디자인 의도 · AI 활용 방식 · 구현 완성도 · 작업 우선순위',
    sources: [],
  },
  upstage: {
    stage:
      '서류·사전 과제 → 기술·협업 인터뷰 → 컬처 인터뷰(바이브 코딩) → 최종 인터뷰',
    assignment: 'Upstage Studio 개선안 1건 · 영어 영상 3분 이내',
    evaluation: '개선안의 실행 가능성 · 우선순위 선정 근거',
    sources: [],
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
          공고 원문
        </a>
      </div>
      <div className={practice ? styles.layout : undefined}>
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
          {guide.sources.length > 0 && (
            <div className={styles.sources}>
              {guide.sources.map((source) => (
                <a
                  key={source.url}
                  href={source.url}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {source.label}
                </a>
              ))}
            </div>
          )}
        </div>
        {practice && (
          <PracticeLink
            className={styles.practice}
            href={'/problems/' + practice.path}
          >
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
          </PracticeLink>
        )}
      </div>
    </section>
  );
}
