import {
  type ProctoringEvent,
  proctoringEventSchema,
  type ProctoringEventType,
  proctoringEventTypeSchema,
} from '@project-c/contracts';
import { z } from 'zod';
import { readStored, writeStored } from '../stored-json';

const OPEN_EVENTS_KEY = 'project-c:proctoring:open-events';
const openEventsSchema = z.object({
  sessionId: z.uuid(),
  events: z.array(proctoringEventSchema),
});

interface EventTrackerOptions {
  readonly sessionId: string;
  /** 서버 시계에 맞춘 지금 시각 */
  readonly getNow: () => number;
  /** 사건이 시작될 때와 끝날 때 같은 ID로 한 번씩 부른다. */
  readonly onChange: (event: ProctoringEvent) => void;
}

/**
 * 벗어난 때와 돌아온 때처럼 이어지는 사건의 처음과 끝을 적는다.
 * 새로고침해도 이어지고 있던 사건을 알 수 있도록 탭에 남긴다.
 */
export class EventTracker {
  private readonly open = new Map<ProctoringEventType, ProctoringEvent>();

  constructor(private readonly options: EventTrackerOptions) {
    const stored = readStored(
      'sessionStorage',
      OPEN_EVENTS_KEY,
      openEventsSchema,
    );
    if (stored?.sessionId === options.sessionId) {
      stored.events.forEach((event) => this.open.set(event.type, event));
    }
  }

  /** 지금 이어지고 있는 사건의 종류를 알린다. 자주 불러도 바뀌었을 때만 적는다. */
  update(isHappening: Readonly<Record<ProctoringEventType, boolean>>): void {
    for (const type of proctoringEventTypeSchema.options) {
      const event = this.open.get(type);
      if (isHappening[type] && !event) {
        this.start(type);
      } else if (!isHappening[type] && event) {
        this.end(event, this.options.getNow());
      }
    }
  }

  finish(endedAt: string): void {
    for (const event of this.open.values()) {
      this.end(event, Date.parse(endedAt));
    }
  }

  private start(type: ProctoringEventType): void {
    const event: ProctoringEvent = {
      id: crypto.randomUUID(),
      type,
      startedAt: new Date(this.options.getNow()).toISOString(),
      endedAt: null,
    };
    this.open.set(type, event);
    this.save(event);
  }

  private end(event: ProctoringEvent, now: number): void {
    this.open.delete(event.type);
    // 컴퓨터의 시계가 뒤로 바뀌어도 서버가 받을 수 있는 값을 보낸다.
    const endedAt = Math.max(now, Date.parse(event.startedAt));
    this.save({ ...event, endedAt: new Date(endedAt).toISOString() });
  }

  private save(event: ProctoringEvent): void {
    writeStored('sessionStorage', OPEN_EVENTS_KEY, {
      sessionId: this.options.sessionId,
      events: [...this.open.values()],
    });
    this.options.onChange(event);
  }
}
