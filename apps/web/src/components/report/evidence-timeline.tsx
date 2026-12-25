'use client';

import {
  IconAlertTriangle,
  IconCpu,
  IconFilePlus,
  IconListCheck,
  IconLock,
  IconMessageCircle,
  IconTerminal2,
  type Icon as TablerIcon,
} from '@tabler/icons-react';
import { useEffect, useState } from 'react';
import { flushSync } from 'react-dom';
import { joinClassNames } from '@/lib/class-names';
import { Button } from '../ui/button';
import { Icon } from '../ui/icon';
import type { Skill } from './skills';

const COLLAPSED_COUNT = 5;

export type RecordKind =
  | 'question'
  | 'instruction'
  | 'file-change'
  | 'command'
  | 'unrecorded'
  | 'submission'
  | 'answers';

export interface ActivityRecord {
  readonly id: string;
  /** 예: 14:08 */
  readonly time: string;
  readonly kind: RecordKind;
  readonly text: string;
  /** 기록에서 확인한 결과. 예: 8분 동안 답했습니다 */
  readonly note?: string;
  /** 이 기록을 근거로 쓴 역량. 한 기록은 한 역량에만 쓴다. */
  readonly skill?: Skill;
}

interface RecordView {
  readonly description: string;
  readonly icon: TablerIcon;
  /** 명령과 파일 이름은 고정폭 글꼴로 적는다. */
  readonly isCode: boolean;
}

const VIEWS: Readonly<Record<RecordKind, RecordView>> = {
  question: {
    description: '고객에게 질문',
    icon: IconMessageCircle,
    isCode: false,
  },
  instruction: { description: 'AI 도구에 지시', icon: IconCpu, isCode: false },
  'file-change': {
    description: 'AI 도구가 파일을 수정',
    icon: IconFilePlus,
    isCode: true,
  },
  command: { description: '명령 실행', icon: IconTerminal2, isCode: true },
  unrecorded: {
    description:
      'AI 기록 없이 파일이 바뀌었습니다. 직접 고쳤을 수 있으며 점수에는 영향이 없습니다.',
    icon: IconAlertTriangle,
    isCode: true,
  },
  submission: {
    description: '이때부터 파일이 고정되었습니다',
    icon: IconLock,
    isCode: false,
  },
  answers: {
    description: 'AI 없이 답변',
    icon: IconListCheck,
    isCode: false,
  },
};

/** 채점 근거에서 해당 기록으로 이동하는 주소 */
export function createRecordHref(recordId: string): string {
  return `#record-${recordId}`;
}

interface EvidenceTimelineProps {
  readonly records: readonly ActivityRecord[];
}

/** 처음에는 앞의 몇 개만 보여 주고, 근거에서 넘어오면 접힌 기록까지 펼친다. */
export function EvidenceTimeline({ records }: EvidenceTimelineProps) {
  const [isExpanded, setIsExpanded] = useState(false);
  const hiddenCount = records.length - COLLAPSED_COUNT;

  useEffect(() => {
    const hashes = records.map(({ id }) => createRecordHref(id));

    function openLinkedRecord(event: MouseEvent): void {
      const link =
        event.target instanceof Element && event.target.closest('a[href]');
      if (link && hashes.includes(link.getAttribute('href') ?? '')) {
        // 브라우저가 기록으로 스크롤하기 전에 펼친다.
        flushSync(() => setIsExpanded(true));
      }
    }

    // 다른 화면에서 기록의 주소로 넘어왔을 때다. 화면을 다 그린 뒤에 펼쳐야 스크롤할 자리가 정해진다.
    const timer = setTimeout(() => {
      if (hashes.includes(location.hash)) {
        flushSync(() => setIsExpanded(true));
        document.getElementById(location.hash.slice(1))?.scrollIntoView();
      }
    });
    document.addEventListener('click', openLinkedRecord);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('click', openLinkedRecord);
    };
  }, [records]);

  return (
    <>
      <ol>
        {records.map((record, index) => (
          <TimelineRecord
            key={record.id}
            record={record}
            isHidden={!isExpanded && index >= COLLAPSED_COUNT}
          />
        ))}
      </ol>
      {hiddenCount > 0 && (
        <div className="px-4 pt-3">
          <Button
            size="small"
            aria-expanded={isExpanded}
            onClick={() => setIsExpanded(!isExpanded)}
          >
            {isExpanded ? '접기' : `기록 ${hiddenCount}개 더 보기`}
          </Button>
        </div>
      )}
    </>
  );
}

interface TimelineRecordProps {
  readonly record: ActivityRecord;
  readonly isHidden: boolean;
}

function TimelineRecord({ record, isHidden }: TimelineRecordProps) {
  const { id, time, kind, text, note, skill } = record;
  const { description, icon, isCode } = VIEWS[kind];
  return (
    <li
      id={`record-${id}`}
      className={joinClassNames(
        'scroll-my-20 grid-cols-[46px_28px_minmax(0,1fr)_auto] items-start gap-x-3 rounded-control px-4 py-[11px] target:bg-blue-selected max-md:grid-cols-[40px_28px_minmax(0,1fr)]',
        isHidden ? 'hidden' : 'grid',
      )}
    >
      <time className="text-caption pt-1 tabular-nums">{time}</time>
      <span
        className={joinClassNames(
          'grid size-7 place-items-center rounded-control',
          kind === 'question' && 'bg-blue-bg text-blue-hover',
          kind === 'unrecorded' && 'bg-caution-bg text-caution-ink',
          kind !== 'question' && kind !== 'unrecorded' && 'bg-soft',
        )}
      >
        <Icon icon={icon} size={16} />
      </span>
      <div className="min-w-0">
        <p
          className={joinClassNames(
            'pt-[3px] text-ink',
            isCode ? 'code-sample' : 'font-medium',
          )}
        >
          {kind === 'question' ? `“${text}”` : text}
        </p>
        <p className="text-caption mt-0.5">
          {note ? `${description}. ${note}` : description}
        </p>
      </div>
      {skill && (
        <span className="text-caption pt-1 font-medium whitespace-nowrap max-md:col-start-3 max-md:pt-0.5">
          {skill}의 근거
        </span>
      )}
    </li>
  );
}
