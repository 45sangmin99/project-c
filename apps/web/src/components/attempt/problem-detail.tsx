import {
  IconArrowRight,
  IconBookmark,
  IconClock,
  IconCpu,
  IconUser,
} from '@tabler/icons-react';
import { Button, ButtonLink } from '../ui/button';
import { Icon } from '../ui/icon';
import { ActionRow, MetaLine, Panel } from '../ui/layout';
import { Deliverables, type Deliverable } from './deliverables';
import styles from './problem-detail.module.css';

export interface ProblemDetailContent {
  readonly title: string;
  readonly difficulty: string;
  readonly job: string;
  /** 고객이 처음 건넨 말. 모호한 그대로 보여 준다. */
  readonly request: string;
  readonly client: string;
  readonly timeLimitMinutes: number;
  readonly tools: string;
  readonly deliverables: readonly Deliverable[];
}

interface ProblemDetailProps {
  readonly problem: ProblemDetailContent;
  readonly startHref: string;
  readonly isBookmarked: boolean;
  readonly onBookmark: (isBookmarked: boolean) => void;
}

/** 자세한 조건이 따로 있다는 힌트나 조건의 개수는 보여 주지 않는다. */
export function ProblemDetail({
  problem,
  startHref,
  isBookmarked,
  onBookmark,
}: ProblemDetailProps) {
  return (
    <Panel className={styles.detail}>
      <MetaLine>
        <span>{problem.difficulty}</span>
        <span>{problem.job}</span>
      </MetaLine>
      <h1 className="title-page">{problem.title}</h1>
      <p className="text-reading">“{problem.request}”</p>
      <dl className={styles.facts}>
        <div>
          <dt>
            <Icon icon={IconClock} size={16} />
            제한 시간
          </dt>
          <dd>{problem.timeLimitMinutes}분</dd>
        </div>
        <div>
          <dt>
            <Icon icon={IconUser} size={16} />
            고객
          </dt>
          <dd>{problem.client}</dd>
        </div>
        <div>
          <dt>
            <Icon icon={IconCpu} size={16} />
            AI 도구
          </dt>
          <dd>{problem.tools}</dd>
        </div>
      </dl>
      <h2 className="title-sub">제출할 것</h2>
      <Deliverables items={problem.deliverables} />
      <ActionRow>
        <Button
          aria-pressed={isBookmarked}
          onClick={() => onBookmark(!isBookmarked)}
        >
          <Icon icon={IconBookmark} size={17} />
          {isBookmarked ? '북마크함' : '북마크'}
        </Button>
        <ButtonLink href={startHref} variant="primary">
          응시 준비하기
          <Icon icon={IconArrowRight} size={16} />
        </ButtonLink>
      </ActionRow>
    </Panel>
  );
}
