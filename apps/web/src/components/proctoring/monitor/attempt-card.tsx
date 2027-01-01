import type { MonitoredAttempt } from '@project-c/contracts';
import Link from 'next/link';
import { memo } from 'react';
import { Chip } from '../../ui/chip';
import { SCENE_ICONS } from '../flags/scene-icons';
import { AttemptState, Issues } from './attempt-parts';
import {
  type BoardApplicant,
  describeLastFlag,
  describeTime,
  listSuspicious,
  shortenScenes,
} from './board-rows';
import { SceneStills } from './scene-stills';
import { describeScenes, getPriority } from './scene-priority';

interface AttemptCardProps {
  readonly applicant: BoardApplicant;
  readonly attempt: MonitoredAttempt;
  readonly recordHref: (applicantId: string, sceneKey: string) => string;
  readonly nowMs: number;
  readonly timeLimitMinutes: number;
}

/**
 * 지원자마다 하나씩, 가장 먼저 볼 장면을 그림으로 보여 준다. 한순간만 보고 판단하면 틀리기 쉬우므로 판단은 영상이
 * 있는 화면에서 하게 한다.
 */
export const AttemptCard = memo(function AttemptCard({
  applicant,
  attempt,
  recordHref,
  nowMs,
  timeLimitMinutes,
}: AttemptCardProps) {
  const scenes = listSuspicious(attempt);
  const [main] = scenes;
  if (!main) {
    return null;
  }
  const { shown, hiddenCount } = shortenScenes(scenes);
  const time = describeTime(attempt, nowMs, timeLimitMinutes);
  return (
    <li className="relative overflow-hidden rounded-panel border border-line bg-surface hover:border-control-border-hover">
      <SceneStills inviteToken={applicant.inviteToken} scenes={main} />
      <div className="grid gap-2.5 p-3.5">
        <div className="flex items-center justify-between gap-2">
          <Link
            href={recordHref(applicant.id, main.longest.key)}
            className="label-field min-w-0 truncate text-ink after:absolute after:inset-0"
          >
            {applicant.name}
          </Link>
          <AttemptState applicant={applicant} attempt={attempt} />
        </div>
        <span className="flex flex-wrap items-center gap-1.5">
          {shown.map((group) => (
            <Chip
              key={group.type}
              icon={SCENE_ICONS[group.type]}
              tone={getPriority(group) === 'first' ? 'warning' : 'neutral'}
            >
              {describeScenes(group)}
            </Chip>
          ))}
          {hiddenCount > 0 && (
            <span className="text-caption text-muted">외 {hiddenCount}종</span>
          )}
        </span>
        {attempt.issues.length > 0 && (
          <span className="text-caption flex flex-wrap items-center gap-1.5 text-muted">
            지금 <Issues issues={attempt.issues} nowMs={nowMs} />
          </span>
        )}
        <p className="text-caption flex justify-between gap-2 text-muted tabular-nums">
          <span>{time}</span>
          {attempt.state === 'in-progress' && attempt.lastFlag && (
            <span>마지막 {describeLastFlag(attempt.lastFlag, nowMs)}</span>
          )}
        </p>
      </div>
    </li>
  );
});
