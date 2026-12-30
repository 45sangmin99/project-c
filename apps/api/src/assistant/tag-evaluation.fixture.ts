/**
 * 문제의 태그가 효과가 있는지 재는 문장. 태그를 적기 전에 원문을 읽고 정했다(2026-12-31).
 * 결과를 보고 기대 값을 고치지 않는다.
 */
export interface TagCase {
  readonly ask: string;
  /** 추천해도 되는 문제. 비어 있으면 추천하지 않아야 한다. */
  readonly allowed: readonly string[];
}

export const TAG_CASES: readonly TagCase[] = [
  {
    ask: '자바로 풀 수 있는 거 있어?',
    allowed: ['musinsa', 'allra-basket', 'opensurvey-list'],
  },
  {
    ask: '자바스크립트로 서버 만드는 과제',
    allowed: ['musinsa', 'babybilly-service'],
  },
  {
    ask: 'FastAPI 써 보고 싶어',
    allowed: ['officeagent-documents', 'musinsa'],
  },
  {
    ask: '레디스 캐시 다뤄 보는 과제',
    allowed: ['babybilly-service', 'officeagent-documents'],
  },
  { ask: 'PostgreSQL 쓰는 거 있어?', allowed: ['postmath-meetup'] },
  {
    ask: '도커로 한 번에 띄우는 과제',
    allowed: ['postmath-meetup', 'babybilly-service'],
  },
  { ask: 'OCR 해 보고 싶다', allowed: ['artinus-ocr'] },
  { ask: '안드로이드 개발자인데 풀 거 있어?', allowed: ['artinus-ocr'] },
  { ask: '테라폼 같은 IaC 다루는 거', allowed: ['officeagent-migration'] },
  {
    ask: '권한 관리랑 감사 로그 설계하는 거',
    allowed: ['wishket-unicommerce'],
  },
  { ask: 'ERP 관련된 거 있나', allowed: ['wishket-unicommerce'] },
  { ask: '프로토타입 만들어서 내는 과제', allowed: ['toss-scheduling'] },
  {
    ask: '코딩 없이 설계만 하는 거',
    allowed: [
      'supalead-tracking',
      'officeagent-migration',
      'wishket-unicommerce',
      'toss-scheduling',
    ],
  },
  {
    ask: '노드 개발자 준비 중이야',
    allowed: ['babybilly-service', 'musinsa'],
  },
  {
    ask: '검색이랑 정렬, 페이징 구현하는 API',
    allowed: ['opensurvey-list', 'postmath-meetup', 'allra-basket'],
  },
  { ask: '외부 결제 연동해 보는 거', allowed: ['allra-basket'] },
  { ask: 'LLM 답변을 스트리밍하는 거', allowed: ['officeagent-documents'] },
  { ask: '중복 이벤트 걸러내는 설계', allowed: ['supalead-tracking'] },
  { ask: '발표 자료까지 만드는 과제', allowed: ['officeagent-migration'] },
  {
    ask: '코틀린 말고 고랭으로 할 만한 거',
    allowed: ['postmath-meetup'],
  },
  { ask: '파이토치로 모델 학습하는 과제', allowed: [] },
  { ask: '유니티 클라이언트 과제', allowed: [] },
  { ask: '엑셀로 매출 분석하는 과제', allowed: [] },
  { ask: 'C++ 과제 있어?', allowed: [] },
  { ask: '블록체인 스마트 컨트랙트 짜는 거', allowed: [] },
  { ask: '러스트로 푸는 거', allowed: [] },
];
