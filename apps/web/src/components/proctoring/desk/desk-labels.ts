import type { DeskItem, FoundObject } from '@project-c/contracts';

/** 응시자에게 치우라고 알리는 말 */
export const CLEAR_LABELS: Readonly<Record<DeskItem, string>> = {
  phone: '지금 쓰는 것 말고 다른 휴대폰',
  book: '책과 공책',
  'sticky-note': '메모지',
  earphones: '이어폰과 헤드폰',
  smartwatch: '스마트워치',
  tablet: '태블릿',
};

/** 사진에서 찾은 것의 이름. 물건은 자리만 찾으므로 object다. 휴대폰이나 책 같은 이름은 예전 기록에만 있다. */
export const OBJECT_NAMES: Readonly<Record<FoundObject['name'], string>> = {
  object: '물건',
  'other-person': '다른 사람',
  'extra-screen': '추가 화면',
  phone: '휴대폰',
  book: '책이나 공책',
  'sticky-note': '메모지',
  earphones: '이어폰',
  smartwatch: '스마트워치',
  tablet: '태블릿',
  monitor: '모니터',
  person: '상반신',
  hand: '손',
};

/** 같은 물건을 여러 개 찾아도 이름은 한 번만 적는다. 예: 휴대폰, 책이나 공책 */
export function listObjectNames(
  objects: readonly Pick<FoundObject, 'name'>[],
): string {
  return [...new Set(objects.map(({ name }) => OBJECT_NAMES[name]))].join(', ');
}
