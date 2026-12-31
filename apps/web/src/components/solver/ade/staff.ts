import type { WorkspaceStaff } from '@project-c/contracts';

/** 담당자 한 사람과 주고받은 말 하나 */
export interface StaffLine {
  readonly isMine: boolean;
  readonly text: string;
  /** 담당자가 보낸 파일. 작업 폴더 기준 경로다. */
  readonly file?: string;
  readonly at?: number;
  /** 답장한 담당자의 말 */
  readonly quote?: string;
}

export interface Talk {
  readonly person: WorkspaceStaff;
  readonly lines: readonly StaffLine[];
  readonly unread: number;
}

/** 담당자를 적지 않은 문제에서 질문을 받는 사람 */
const DEFAULT_ID = 'staff';

/** 이 문제에서 질문할 수 있는 사람. 빈 목록이면 채팅이 없는 문제다. */
export function listStaff(
  staff: readonly WorkspaceStaff[] | undefined,
  client: string,
): readonly WorkspaceStaff[] {
  return staff ?? [{ id: DEFAULT_ID, name: '담당자', team: client, role: '' }];
}

/** 서버에 보낼 담당자의 번호. 담당자를 적지 않은 문제에는 넣지 않는다. */
export function addressOf(person: WorkspaceStaff): string | undefined {
  return person.id === DEFAULT_ID ? undefined : person.id;
}

interface ServerLine {
  readonly role: string;
  readonly text: string;
  readonly person?: string;
  readonly at?: number;
  readonly quote?: string;
}

/**
 * 서버의 말을 사람마다 나눈다. 누구의 말인지 적히지 않은 것은 첫 담당자의 것이다.
 * read는 사람마다 읽은 담당자의 말의 수다.
 */
export function groupTalks(
  staff: readonly WorkspaceStaff[],
  lines: readonly ServerLine[],
  read: Readonly<Record<string, number>>,
): readonly Talk[] {
  const known = new Set(staff.map(({ id }) => id));
  return staff.map((person, index) => {
    const own = lines.filter((line) =>
      line.person !== undefined && known.has(line.person)
        ? line.person === person.id
        : index === 0,
    );
    const talk = [
      ...(person.opening ?? []).map((item): StaffLine => ({
        isMine: false,
        text: 'text' in item ? item.text : (item.note ?? ''),
        file: 'file' in item ? item.file : undefined,
      })),
      ...own.map((line): StaffLine => ({
        isMine: line.role === 'me',
        text: line.text,
        at: line.at,
        quote: line.quote,
      })),
    ];
    const count = countTheirs(talk);
    // 다른 기기에서 이어 풀 때는 읽은 기록이 없다. 이미 물어본 사람의 말은 읽은 것으로 본다.
    const seen =
      read[person.id] ?? (talk.some(({ isMine }) => isMine) ? count : 0);
    return { person, lines: talk, unread: Math.max(0, count - seen) };
  });
}

export function countTheirs(lines: readonly StaffLine[]): number {
  return lines.filter(({ isMine }) => !isMine).length;
}

/** 확인한 내용에 함께 적는 자리. 누구의 몇 번째 말인지 가리킨다. */
export function sourceOf(person: string, index: number): string {
  return `${person}:${index}`;
}

export function parseSource(
  source: string,
): { readonly person: string; readonly index: number } | undefined {
  const [person, index] = source.split(':');
  return index === undefined ? undefined : { person, index: Number(index) };
}
