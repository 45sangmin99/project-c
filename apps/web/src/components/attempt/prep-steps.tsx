import { IconCheck, IconX } from '@tabler/icons-react';
import type { ReactNode } from 'react';
import { Icon } from '../ui/icon';
import { Panel } from '../ui/layout';
import styles from './prep-steps.module.css';

export interface PrepStep {
  readonly title: string;
  readonly state: 'done' | 'current' | 'waiting' | 'failed';
  readonly description?: string;
  /** 지금 할 단계나 실패한 단계에만 버튼을 둔다. */
  readonly action?: ReactNode;
}

interface PrepStepsProps {
  readonly steps: readonly PrepStep[];
}

export function PrepSteps({ steps }: PrepStepsProps) {
  return (
    <Panel>
      <ol className={styles.steps}>
        {steps.map((step, index) => (
          <li
            key={step.title}
            className={
              step.state === 'waiting' ? undefined : styles[step.state]
            }
            aria-current={step.state === 'current' ? 'step' : undefined}
          >
            <span className={styles.marker}>
              <StepMarker state={step.state} number={index + 1} />
            </span>
            <span>
              <strong>{step.title}</strong>
              {step.description && <small>{step.description}</small>}
            </span>
            {step.state === 'done' ? <small>완료</small> : step.action}
          </li>
        ))}
      </ol>
    </Panel>
  );
}

interface StepMarkerProps {
  readonly state: PrepStep['state'];
  readonly number: number;
}

function StepMarker({ state, number }: StepMarkerProps) {
  switch (state) {
    case 'done':
      return <Icon icon={IconCheck} size={15} />;
    case 'failed':
      return <Icon icon={IconX} size={15} />;
    case 'current':
    case 'waiting':
      return number;
    default:
      throw new Error(`처리하지 않은 단계: ${state satisfies never}`);
  }
}
