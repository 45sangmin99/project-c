import { randomUUID } from 'node:crypto';
import { monitorEventLoopDelay } from 'node:perf_hooks';
import { setTimeout as sleep } from 'node:timers/promises';
import { COMPUTER_BEAT_MS, type SegmentUpload } from '@project-c/contracts';
import {
  type Applicant,
  type ApplicantMessage,
  type ApplicantPlan,
  getPercentiles,
  type Incident,
  MEASURE_MS,
  SEGMENT_MS,
  sleepUntil,
} from './plan.ts';
import { sendHttp } from './http.ts';

// 브라우저 대신 응시자의 요청을 보낸다. 간격은 apps/web의 시험 중 값과 같다.
const PHONE_BEAT_MS = 4000;
/** 영상은 저장소로 바로 가고 API를 거치지 않으므로 작은 파일로 대신한다. */
const VIDEO = Buffer.alloc(64);

const loopDelay = monitorEventLoopDelay({ resolution: 10 });
const requestMs: number[] = [];
const failures: Record<string, number> = {};

function send(message: ApplicantMessage): void {
  process.send?.(message);
}

/** 화면 안에서 고개를 조금씩 움직이고, 가끔 옆을 길게 본다. */
function createYaws(): number[] {
  const turned = Math.random() < 0.02 ? 45 : 0;
  return Array.from(
    { length: 10 },
    () => turned + Math.round((Math.random() - 0.5) * 30),
  );
}

function countFailure(reason: string): void {
  failures[reason] = (failures[reason] ?? 0) + 1;
}

process.once('message', (plan: ApplicantPlan) => {
  run(plan).catch((error: unknown) => {
    console.error(error);
    process.exit(1);
  });
});

async function run(plan: ApplicantPlan): Promise<void> {
  const incidents = new Map(
    plan.incidents.map((incident) => [incident.applicantIndex, incident]),
  );
  await sleepUntil(plan.startsAt);
  loopDelay.enable();
  await Promise.all(
    plan.applicants.map((applicant, index) =>
      new SimulatedApplicant(plan, applicant, incidents.get(index)).run(),
    ),
  );
  loopDelay.disable();
  send({
    kind: 'finished',
    stats: {
      requestCount: requestMs.length,
      failures,
      requestMs: getPercentiles(requestMs),
      loopDelayP99Ms: Math.round(loopDelay.percentile(99) / 1e6),
    },
  });
  process.disconnect();
}

class SimulatedApplicant {
  private readonly plan: ApplicantPlan;
  private readonly applicant: Applicant;
  private readonly incident: Incident | undefined;

  constructor(
    plan: ApplicantPlan,
    applicant: Applicant,
    incident: Incident | undefined,
  ) {
    this.plan = plan;
    this.applicant = applicant;
    this.incident = incident;
  }

  async run(): Promise<void> {
    const { phaseMs } = this.applicant;
    await Promise.all([
      this.repeat(SEGMENT_MS, phaseMs, (at) => this.sendSegment('camera', at)),
      this.repeat(SEGMENT_MS, phaseMs, (at) => this.sendSegment('screen', at)),
      this.repeat(SEGMENT_MS, phaseMs, (at) => this.sendSegment('phone', at)),
      this.repeat(PHONE_BEAT_MS, phaseMs % PHONE_BEAT_MS, () => this.beat()),
      this.repeat(COMPUTER_BEAT_MS, (phaseMs * 7) % COMPUTER_BEAT_MS, () =>
        this.beatComputer(),
      ),
      this.runIncident(),
    ]);
  }

  /** 앞의 요청이 늦어도 다음 것을 제때 보낸다. 서버가 느려졌다고 부하가 줄면 안 된다. */
  private async repeat(
    intervalMs: number,
    offsetMs: number,
    act: (at: number) => Promise<void>,
  ): Promise<void> {
    const actions: Promise<void>[] = [];
    for (let atMs = offsetMs; atMs < MEASURE_MS; atMs += intervalMs) {
      const at = this.plan.startsAt + atMs;
      await sleepUntil(at);
      actions.push(act(at));
    }
    await Promise.all(actions);
  }

  private isPhoneOff(): boolean {
    if (this.incident?.type !== 'phone-lost') {
      return false;
    }
    const sinceMs = Date.now() - this.plan.startsAt - this.incident.atMs;
    return sinceMs >= 0 && sinceMs < this.incident.lastsMs;
  }

  private async runIncident(): Promise<void> {
    const { incident } = this;
    if (!incident) {
      return;
    }
    const { inviteToken } = this.applicant;
    const { type } = incident;
    await sleepUntil(this.plan.startsAt + incident.atMs);
    if (type === 'phone-lost') {
      // 휴대폰은 마지막 소식에서 10초가 지나야 끊긴 것이므로, 마지막 소식의 시각은 beat가 적는다.
      send({
        kind: 'incident',
        incident: { inviteToken, type, visibleFrom: this.lastBeatAt + 10_000 },
      });
      await sleep(incident.lastsMs);
      send({ kind: 'incident-ended', inviteToken, endedAt: Date.now() });
      return;
    }
    const id = randomUUID();
    const startedAt = new Date();
    const waitMs = type === 'window-left' ? 3000 : 0;
    send({
      kind: 'incident',
      incident: { inviteToken, type, visibleFrom: +startedAt + waitMs },
    });
    const event = { id, type, startedAt: startedAt.toISOString() };
    await this.post('events', { ...event, endedAt: null });
    await sleepUntil(+startedAt + incident.lastsMs);
    const endedAt = new Date();
    send({ kind: 'incident-ended', inviteToken, endedAt: +endedAt });
    await this.post('events', { ...event, endedAt: endedAt.toISOString() });
  }

  private lastBeatAt = 0;

  private async beat(): Promise<void> {
    if (this.isPhoneOff()) {
      return;
    }
    await this.post('phone/heartbeat', { isActive: true });
    this.lastBeatAt = Date.now();
  }

  private async beatComputer(): Promise<void> {
    await this.post('heartbeat', { isRecording: true, isFaceAway: false });
  }

  /** at에 녹화를 마친 조각을 올린다. */
  private async sendSegment(
    channel: 'camera' | 'screen' | 'phone',
    at: number,
  ): Promise<void> {
    if (channel === 'phone' && this.isPhoneOff()) {
      return;
    }
    const id = randomUUID();
    const path = channel === 'phone' ? 'phone/segments' : 'segments';
    const isCamera = channel === 'camera';
    const upload = await this.post<SegmentUpload>(path, {
      id,
      channel,
      startedAt: new Date(at - SEGMENT_MS).toISOString(),
      durationMs: SEGMENT_MS,
      mimeType: 'video/webm',
      byteSize: VIDEO.length,
      ...(channel === 'phone'
        ? {}
        : {
            faceCounts: isCamera ? Array.from({ length: 10 }, () => 1) : null,
            faceSimilarity: isCamera ? 0.7 : null,
            headYaws: isCamera ? createYaws() : null,
          }),
    });
    if (!upload?.uploadUrl) {
      return;
    }
    const stored = await sendHttp(upload.uploadUrl, {
      method: 'PUT',
      body: VIDEO,
      headers: { 'content-type': 'video/webm', 'if-none-match': '*' },
    }).catch(() => null);
    if (stored?.status !== 200) {
      countFailure('저장소');
      return;
    }
    await this.post(`${path}/${id}/confirm`);
  }

  private post<T>(path: string, body?: unknown): Promise<T | null> {
    return this.request<T>('POST', path, body);
  }

  private async request<T>(
    method: 'GET' | 'POST',
    path: string,
    body?: unknown,
  ): Promise<T | null> {
    const { sessionId, computerToken, phoneToken } = this.applicant;
    const startedAt = performance.now();
    try {
      const { status, text } = await sendHttp(
        `${this.plan.apiUrl}/api/proctoring/sessions/${sessionId}/${path}`,
        {
          method,
          ...(body ? { body: JSON.stringify(body) } : {}),
          headers: {
            cookie: `proctoring_${sessionId}=${computerToken}; proctoring_phone_${sessionId}=${phoneToken}`,
            ...(body ? { 'content-type': 'application/json' } : {}),
          },
        },
      );
      requestMs.push(performance.now() - startedAt);
      if (status >= 400) {
        countFailure(`${path.split('/')[0]} ${status}`);
        return null;
      }
      return text ? (JSON.parse(text) as T) : null;
    } catch (error) {
      countFailure(error instanceof Error ? error.name : String(error));
      return null;
    }
  }
}
