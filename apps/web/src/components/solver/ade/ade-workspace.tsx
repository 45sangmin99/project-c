'use client';

import type { WorkspaceStatus } from '@project-c/contracts';
import { useCallback, useReducer, useRef } from 'react';
import { z } from 'zod';
import type { PracticeProps } from '../practice/practice-workspace';
import { usePracticeLink } from '../practice/use-practice-link';
import { WorkDesktopView } from '../practice/work-desktop';
import { AdeScreen } from './ade-screen';
import { TrialReady } from './trial-ready';
import { emptySessions, receiveSessions } from './sessions-state';

const stateSchema = z.object({ type: z.literal('session.state') });

export interface AdeWorkspaceProps {
  readonly problem: PracticeProps;
  readonly attempt: WorkspaceStatus;
  readonly adopt: (next: WorkspaceStatus) => void;
  readonly offset: number;
  readonly serverNotice: string;
}

/**
 * 새 풀이 화면. AI를 고르고 로그인하는 준비 단계는 기존 화면을 그대로 쓰고, 문제를 시작하면 새 화면으로 바꾼다.
 * 연결은 여기에서 한 번만 열어 화면이 바뀌어도 끊기지 않는다.
 */
export function AdeWorkspace(props: AdeWorkspaceProps) {
  const [state, receive] = useReducer(
    (current: typeof emptySessions, packet: unknown) =>
      receiveSessions(current, packet, Date.now()),
    emptySessions,
  );
  // 파일과 터미널의 소식은 화면이 직접 읽는다. 화면이 없는 동안에는 세션의 소식만 모은다.
  const screen = useRef<((packet: unknown) => void) | null>(null);
  // 풀이를 시작하면 새 화면이 뜨기 전에 작업 공간의 상태가 먼저 온다. 남겨 두었다가 건넨다.
  const early = useRef<unknown>(null);
  const onPacket = useCallback((packet: unknown) => {
    receive(packet);
    if (stateSchema.safeParse(packet).success) {
      early.current = packet;
    }
    screen.current?.(packet);
  }, []);
  const link = usePracticeLink(props.attempt, onPacket);
  const { state: stage, provider, problemId, problemVersionId } = props.attempt;
  // 문항에 답하는 기업 과제는 답안지가 있는 기존 화면에서만 풀 수 있다.
  const isAssessment =
    !!problemVersionId &&
    problemId.startsWith('rastra-') &&
    (!provider || provider === 'raon');
  if (props.attempt.trial && stage === 'READY') {
    return <TrialReady {...props} link={link} />;
  }
  if (stage === 'READY' || (isAssessment && !props.attempt.trial)) {
    return <WorkDesktopView {...props} link={link} />;
  }
  return (
    <AdeScreen
      {...props}
      link={link}
      state={state}
      listener={screen}
      early={early}
    />
  );
}
