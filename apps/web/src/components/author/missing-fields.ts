import type { HiddenFileKind, ProblemContent } from './authored-problem';

/** 화면에서 빠진 항목으로 옮겨 갈 때 쓰는 요소의 id */
export const FIELD_IDS = {
  title: 'problem-title',
  client: 'problem-client',
  scene: 'problem-scene',
  request: 'problem-request',
  timeLimit: 'problem-time-limit',
  difficulty: 'problem-difficulty',
  addCondition: 'add-condition',
  addStarterFile: 'add-starter-file',
} as const;

export const HIDDEN_FILE_KINDS: readonly {
  readonly kind: HiddenFileKind;
  readonly label: string;
  readonly folder: string;
}[] = [
  { kind: 'data', label: '숨긴 데이터', folder: 'hidden/' },
  { kind: 'correct', label: '정답 예시', folder: 'examples/correct/' },
  { kind: 'wrong', label: '오답 예시', folder: 'examples/wrong/' },
];

export function getTopicId(conditionId: number): string {
  return `condition-${conditionId}-topic`;
}

export function getAnswerId(conditionId: number): string {
  return `condition-${conditionId}-answer`;
}

export function getAddFileId(kind: HiddenFileKind): string {
  return `add-${kind}-file`;
}

/** 운영자가 고쳐 달라고 고른 항목(listReviewPlaces)의 입력. 옮겨 갈 수 있는 요소의 id다. */
export function getPlaceFieldId(place: string): string | undefined {
  const conditionId = /^condition-(\d+)$/.exec(place)?.[1];
  return conditionId === undefined
    ? PLACE_FIELD_IDS.get(place)
    : getTopicId(Number(conditionId));
}

const PLACE_FIELD_IDS: ReadonlyMap<string, string> = new Map([
  ['title', FIELD_IDS.title],
  ['client', FIELD_IDS.client],
  ['scene', FIELD_IDS.scene],
  ['request', FIELD_IDS.request],
  ['time-limit', FIELD_IDS.timeLimit],
  ['difficulty', FIELD_IDS.difficulty],
  ['starter-files', FIELD_IDS.addStarterFile],
  ['hidden-files', getAddFileId('data')],
]);

export interface MissingField {
  /** 채울 입력이나 버튼의 id */
  readonly fieldId: string;
  readonly label: string;
}

/** 공개를 신청하기 전에 채워야 할 항목을 화면에 나오는 순서로 찾는다. */
export function findMissingFields(
  content: ProblemContent,
): readonly MissingField[] {
  const missing: MissingField[] = [];
  function addUnless(isFilled: boolean, fieldId: string, label: string): void {
    if (!isFilled) {
      missing.push({ fieldId, label });
    }
  }

  addUnless(content.title.trim() !== '', FIELD_IDS.title, '문제 이름');
  addUnless(content.client.trim() !== '', FIELD_IDS.client, '고객');
  addUnless(content.scene.trim() !== '', FIELD_IDS.scene, '상황');
  addUnless(content.request.trim() !== '', FIELD_IDS.request, '의뢰');
  addUnless(
    content.timeLimitMinutes !== null,
    FIELD_IDS.timeLimit,
    '제한 시간',
  );
  addUnless(content.difficulty !== null, FIELD_IDS.difficulty, '난이도');
  addUnless(content.conditions.length > 0, FIELD_IDS.addCondition, '숨긴 조건');
  for (const [index, { id, topic, answer }] of content.conditions.entries()) {
    const name = `조건 ${index + 1}`;
    addUnless(topic.trim() !== '', getTopicId(id), `${name}의 관련 주제`);
    addUnless(
      answer.trim() !== '',
      getAnswerId(id),
      `${name}에서 알려 줄 내용`,
    );
  }
  for (const { kind, label } of HIDDEN_FILE_KINDS) {
    addUnless(
      content.hiddenFiles.some((file) => file.kind === kind),
      getAddFileId(kind),
      label,
    );
  }
  return missing;
}
