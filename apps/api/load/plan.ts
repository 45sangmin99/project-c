import { setTimeout as sleep } from 'node:timers/promises';

/** 측정 한 번의 계획. 응시자를 흉내 내는 프로세스와 결과를 재는 프로세스가 함께 쓴다. */

export const SEGMENT_MS = 10_000;
/** 담당자에게 보여야 하는 문제가 생기는 구간. 측정을 시작한 때부터 센다. */
const INCIDENTS_FROM_MS = 15_000;
const INCIDENTS_UNTIL_MS = 45_000;
export const MEASURE_MS = 70_000;

export interface Applicant {
  readonly sessionId: string;
  readonly inviteToken: string;
  readonly computerToken: string;
  readonly phoneToken: string;
  /** 모두 같은 때에 보내지 않도록 응시자마다 다르게 늦춘다. */
  readonly phaseMs: number;
}

export type IncidentType = 'monitor-added' | 'window-left' | 'phone-lost';

export interface Incident {
  readonly applicantIndex: number;
  readonly type: IncidentType;
  readonly atMs: number;
  readonly lastsMs: number;
}

/** 응시자를 흉내 내는 프로세스가 문제를 서버에 알린 뒤에 보내는 소식 */
export interface IncidentReport {
  readonly inviteToken: string;
  readonly type: IncidentType;
  /** 서버가 이 시각부터는 문제로 볼 수 있다. 일부러 기다리는 3초와 10초가 지난 때다. */
  readonly visibleFrom: number;
}

export interface ApplicantPlan {
  readonly apiUrl: string;
  readonly startsAt: number;
  readonly applicants: readonly Applicant[];
  readonly incidents: readonly Incident[];
}

export type ApplicantMessage =
  | { readonly kind: 'incident'; readonly incident: IncidentReport }
  | {
      readonly kind: 'incident-ended';
      readonly inviteToken: string;
      readonly endedAt: number;
    }
  | { readonly kind: 'finished'; readonly stats: ApplicantStats };

export interface ApplicantStats {
  readonly requestCount: number;
  readonly failures: Readonly<Record<string, number>>;
  readonly requestMs: Percentiles;
  /** 이 프로세스가 밀린 시간. 크면 서버가 아니라 측정하는 쪽이 느린 것이다. */
  readonly loopDelayP99Ms: number;
}

export interface Percentiles {
  readonly count: number;
  readonly p50: number;
  readonly p95: number;
  readonly p99: number;
  readonly max: number;
}

const LASTS_MS: Readonly<Record<IncidentType, number>> = {
  'monitor-added': 20_000,
  'window-left': 8000,
  'phone-lost': 25_000,
};
const TYPES: readonly IncidentType[] = [
  'monitor-added',
  'window-left',
  'phone-lost',
];

/** 응시자마다 문제를 하나까지만 만든다. 다시 재도 같은 때에 같은 문제가 생긴다. */
export function planIncidents(applicantCount: number): Incident[] {
  const count = Math.min(applicantCount, Math.max(30, applicantCount / 10));
  const step = Math.floor(applicantCount / count);
  return Array.from({ length: count }, (_, index) => {
    const type = TYPES[index % TYPES.length];
    return {
      applicantIndex: index * step,
      type,
      atMs:
        INCIDENTS_FROM_MS +
        ((INCIDENTS_UNTIL_MS - INCIDENTS_FROM_MS) * index) / count,
      lastsMs: LASTS_MS[type],
    };
  });
}

export function getPercentiles(values: readonly number[]): Percentiles {
  const sorted = values.toSorted((a, b) => a - b);
  function at(ratio: number): number {
    const index = Math.ceil(sorted.length * ratio) - 1;
    return Math.round(sorted[Math.max(0, index)] ?? 0);
  }
  return {
    count: sorted.length,
    p50: at(0.5),
    p95: at(0.95),
    p99: at(0.99),
    max: at(1),
  };
}

export async function sleepUntil(at: number): Promise<void> {
  await sleep(Math.max(0, at - Date.now()));
}
