import type { DetectedPart, FoundObject } from '@project-c/contracts';

/** 치울 것과 보이지 않는 것을 고치는 방법. 휴대폰과 컴퓨터가 같은 말로 안내한다. */
export function describeClutter(
  objects: readonly Pick<FoundObject, 'name'>[],
  missingParts: readonly DetectedPart[] = [],
): string[] {
  const has = (wanted: FoundObject['name']) =>
    objects.some(({ name }) => name === wanted);
  return [
    ...(has('object') ? ['표시한 물건을 치워 주세요.'] : []),
    ...(has('other-person')
      ? ['다른 사람이 보입니다. 혼자 있는 곳에서 찍어 주세요.']
      : []),
    ...(has('extra-screen')
      ? [
          '화면이 두 대 이상 보입니다. 한 대만 남기고 치우거나 천으로 가려 주세요.',
        ]
      : []),
    ...(missingParts.length > 0
      ? [
          `휴대폰의 자리를 옮겨 ${missingParts.map((part) => PART_NAMES[part]).join('와 ')}도 나오게 해 주세요.`,
        ]
      : []),
  ];
}

const PART_NAMES: Readonly<Record<DetectedPart, string>> = {
  monitor: '모니터',
  person: '상반신',
};
