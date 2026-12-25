import { z } from 'zod';

export const LIMIT = 120 * 60;
export const UPDATE_AT = 80 * 60;
export const CHANGE_FILE = '주문변경내역_1420.xlsx';
export const UPDATE_MESSAGE =
  '고객센터에서 방금 변경 내역을 보내 왔어요. 아직 물류센터에 넘기기 전인데 이 내용도 반영해 주실 수 있나요?';
export const INITIAL_FILES = [
  '주문내역.xlsx',
  '상품목록.xlsx',
  '입고예정표.xlsx',
  '입고검수내역.xlsx',
  '고객상담내역.csv',
  '출고이력.csv',
  '문자발송내역.csv',
  '출고요청서_양식.xlsx',
  '배송정책.md',
];
export const STORAGE_KEY = 'ai-baekjoon:commerce:1025:v1';
const turnSchema = z.object({
  question: z.string(),
  reply: z.string(),
  time: z.number(),
});
export const sessionSchema = z.object({
  elapsed: z.number().int().min(0).max(LIMIT).default(0),
  updated: z.boolean().default(false),
  turns: z.array(turnSchema).default([]),
  notes: z.string().default(''),
  source: z.string().default(''),
  archive: z.string().default(''),
  phase: z.enum(['work', 'reflect', 'done']).default('work'),
  answers: z.array(z.string()).length(3).default(['', '', '']),
});
export type Session = z.infer<typeof sessionSchema>;

export function readSession(): Session {
  return sessionSchema.parse(
    JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}'),
  );
}

export function isReleased(session: Session, elapsed: number): boolean {
  return session.updated || elapsed >= UPDATE_AT;
}

export function getQuestions(session: Session): string[] {
  const evidence = session.notes + ' ' + session.source;
  const prioritizesPayment = /결제|paid[_-]?at|payment|입금/.test(evidence);
  const hasSupport = /상담|선출고|분리배송|부분배송|csLog|답변|약속/i.test(
    evidence,
  );
  const hasWarehouse = /물류|엑셀|xlsx|출고요청|출고 요청|export/i.test(
    evidence,
  );
  return [
    prioritizesPayment
      ? '결제 시각을 어떻게 사용했나요? 지난주에도 지연 안내를 받은 주문과 먼저 결제한 주문이 같은 옵션을 기다린다면 어떻게 처리하겠어요?'
      : '박지현 님과 나눈 대화 중 구현 범위를 바꾼 답변은 무엇이었나요? 주문 한 건을 골라 그 결정이 화면에 어떻게 반영됐는지 설명해 주세요.',
    hasSupport
      ? '2431번과 2472번의 상담 내용을 AI가 같은 의미로 해석했다면 무엇으로 검증할 수 있나요? 14시 20분 자료를 반영하기 전과 후를 구분해 설명해 주세요.'
      : 'AI가 제안한 처리 방법 중 원본 자료와 직접 대조한 것 하나를 골라 주세요. 어떤 주문과 열을 확인했고 무엇을 바꿨나요?',
    hasWarehouse
      ? '물류센터에 요청서를 넘긴 직후 취소가 들어온다면 지금 구현한 기능으로 어디까지 대응할 수 있나요? 이미 전달된 요청은 어떻게 확인하겠어요?'
      : '14시 20분 변경 내역을 같은 도구에 두 번 반영하면 어떤 일이 생기나요? 검토 결과가 사라지거나 고객 안내가 중복되는지 어떻게 확인하겠어요?',
  ];
}

const ROUTINE =
  '관리자에서 주문을 내려받고 검수표랑 맞춰 봐요. 오늘 보낼 건 센터에 넘기고, 기다리셔야 하는 분들께는 문자를 드려요.';
const DIFFICULTY =
  '코트만 산 분은 금방 보는데 같이 산 옷이 있으면 주문마다 상담창을 열어요. 아까도 똑같이 니트를 산 두 분을 서로 다르게 처리해야 했어요.';
const CONSULT =
  '상담원이 이미 “다른 옷은 먼저 보내 드릴게요”라고 안내한 건이 있어요. 2431번과 2440번 상담을 같이 보시면 왜 따로 확인하는지 아실 거예요.';
const PAYMENT =
  '옵션별로 결제 완료가 빠른 분부터 잡아요. 무통장입금은 주문하고 나중에 입금할 수 있어서 주문 시각으로 줄을 세우면 순서가 달라져요.';
const INCIDENT =
  '지난번엔 오전에 지연 명단을 만들고 오후에 그대로 문자를 보냈어요. 다른 직원이 그사이에 처리한 주문이 섞여 있었죠. 이번엔 안내 직전에 한 번 더 맞춰 보고 싶어요.';
const PROCESS =
  '출고요청서 양식 그대로 엑셀을 받아요. 센터에서 주문상품번호, 상품·옵션 코드, 수량, 배송지코드로 작업해요. 주문번호만 주면 니트만 보내야 하는지도 알 수 없어요.';
const SPLIT =
  '기본은 합배송이에요. 배송비를 두 번 내야 하거든요. 저희 사정으로 늦어져서 먼저 보내 드리기로 약속한 경우엔 저희가 추가 운임을 부담해요.';
const REQUEST =
  '고객 문의만 있고 상담원 답변이 비었다면 제가 확인해야 해요. 먼저 보내겠다고 약속했거나 승인이 난 건과 구분해 주세요.';
const NOTICE =
  '지난주에 한 번 미루면서 오늘까지 보내 드리겠다고 한 분도 있어요. 문자발송내역에서 확인해요. 그분께 첫 지연 때랑 똑같은 문자를 드리긴 어려워요.';

export function replyTo(
  question: string,
  previous: string,
  updated: boolean,
): string {
  const q = question.replace(/\s/g, '').toLowerCase();
  const follow =
    /^(왜|어째서|어떻게|예를|예시|예를들|구체|자세|어떤|그게|무슨|그럼|그건|가령|사례|다르게|뭐가)/.test(
      q,
    );
  if (/정답|대신풀|코드짜|코드작성|점수|채점/.test(q)) {
    return '저는 운영팀에서 주문을 맡고 있어요. 실제 업무나 자료에 관해 물어봐 주세요.';
  }
  if (
    updated &&
    /변경내역|변경파일|달라졌|업데이트|새자료|14시|1420|취소건/.test(q)
  ) {
    return '오후 1시 주문서 이후에 확정된 변경만 담았어요. 변경번호 하나가 처리 한 건이고, 주문상품번호가 비어 있으면 주문 전체에 적용돼요. 센터에는 아직 안 넘겼어요.';
  }
  if (/2431/.test(q) && /2440/.test(q)) {
    return CONSULT;
  }
  if (/2472/.test(q)) {
    return updated
      ? '고객센터에서 머플러 먼저 보내 드리기로 확정했대요. 전달한 변경 내역의 상담메모를 확인해 주세요.'
      : '머플러 문의는 들어왔는데 아직 답변을 못 드렸어요. 확인하고 알려 드릴게요.';
  }
  if (/2440/.test(q)) {
    return '이사 예정인 분이에요. 새 주소는 아직 못 받았으니 출고 전에 확인해야 해요. 상담 메모를 보세요.';
  }
  if (/2458/.test(q)) {
    return '슬랙스가 먼저 나간 것 같아요. 출고이력에서 주문상품번호까지 대조해 보세요.';
  }
  if (/2431/.test(q)) {
    return updated
      ? '배송지 변경이 확정됐어요. 먼저 보내기로 한 니트에도 새 주소를 써야 해요.'
      : '코트가 늦으면 니트는 오늘 꼭 보내 드리겠다고 어제 답변했어요.';
  }
  if (/베이지l|초과|발주보다|예정보다많|생산량보다/.test(q)) {
    return '예약 마감 뒤에 사이즈 변경을 받아서 베이지 L이 발주보다 10벌 늘었어요. 공장 계획은 그대로고, 확정된 옵션은 주문내역에 반영했어요.';
  }
  if (
    /재지연|두번|여러번|또밀|한번더|지난주|재안내|이전안내|기존안내|문자발송내역/.test(
      q,
    )
  ) {
    return /우선|먼저|순서/.test(q)
      ? '두 번째 지연이라고 출고 순서를 바꾸지는 않아요. 안내할 때 지난 약속을 확인해요.'
      : NOTICE;
  }
  if (/실수|사고|지난번|잘못|오발송|이미받|오류|문자가나|오안내|항의/.test(q)) {
    return INCIDENT;
  }
  if (/마감|몇시|시간제한/.test(q)) {
    return '오늘 출고분은 오후 3시까지예요. 그때까지 물류센터에 한 번에 넘겨요.';
  }
  if (
    /입금|결제|선착순|우선순위|먼저배정|먼저출고|먼저줘|누구|어떤고객|주문순|주문(한|하신)?(시간|시각|일시|일자|일|날짜)|배분|할당|배정|부족|출고순|선정기준|출고기준|공평/.test(
      q,
    )
  ) {
    return PAYMENT;
  }
  if (/택배비|배송비|추가비|운임|왜합배송|전부먼저|다먼저/.test(q)) {
    return SPLIT;
  }
  if (
    /요청만|문의만|승인|약속|답변|요청과|미답|요청한|요청을|요청하면|요청했|요청만한/.test(
      q,
    ) &&
    /선출|분리|개별|부분|고객|상담|문의|답변|약속|미답/.test(q)
  ) {
    return REQUEST;
  }
  if (
    /선출고|부분출|합배송|분리배송|부분배송|나눠|따로보내|먼저보내|먼저발송|분할배송|같이보내|일부상품/.test(
      q,
    )
  ) {
    return SPLIT;
  }
  if (
    /상담|같이산|함께산|묶음|니트|여러상품|다른상품|다른옷|복수상품/.test(q)
  ) {
    return CONSULT;
  }
  if (/이미출고|기출고|이미나간|출고이력|중복출고|기존출고|배송완료/.test(q)) {
    return '주문서에는 결제 상태만 보여요. 먼저 보낸 상품은 출고이력에 남아요. 2458번처럼 일부만 나간 주문도 있습니다.';
  }
  if (/납품|언제입고|다음주|언제들어|입고일|도착일|날짜|입고예정일/.test(q)) {
    return '공장에서는 다음 주 중이라고만 했어요. 출고일도 도착일도 지금은 확답할 수 없어요.';
  }
  if (
    /물류|양식|요청서|전달|넘기|보내면되|내보내|결과물|파일형식|엑셀형식/.test(
      q,
    )
  ) {
    return PROCESS;
  }
  if (/재고|실물|검수|입고량|입고수량|수량표|700|1200|옵션별/.test(q)) {
    return '공장 예정표는 처음 잡은 계획이에요. 실제로 보낼 수 있는 건 방금 창고에서 검수한 옵션별 수량이에요. 코트 말고 다른 상품도 같이 적혀 있어요.';
  }
  if (/문자|알림|고객안내|지연안내|연락/.test(q)) {
    return NOTICE;
  }
  if (/취소|배송지|주소|옵션변경|변경사항/.test(q)) {
    return '센터에 넘기기 전까지 고객센터에서 변경을 받아요. 확정된 내용은 따로 모아서 보내 줍니다. 주소는 배송지코드로 적어 주세요.';
  }
  if (/어떤기능|원하는|원하시|필요한|필요하|만들|웹앱|해결하고/.test(q)) {
    return '오늘 보낼 주문을 정리하고 기다릴 분께 정확히 안내하고 싶어요. 제가 지금 어떻게 처리하는지부터 말씀드릴까요?';
  }
  if (
    /불편|번거|어렵|어려|힘들|힘든|오래|문제점|사례|가장|시간이|애로|병목|곤란|복잡/.test(
      q,
    )
  ) {
    return DIFFICULTY;
  }
  if (follow) {
    if (previous === DIFFICULTY) {
      return CONSULT;
    }
    if (previous === CONSULT) {
      return SPLIT;
    }
    if (previous === SPLIT) {
      return REQUEST;
    }
    if (previous === ROUTINE) {
      return DIFFICULTY;
    }
    if (previous === INCIDENT) {
      return NOTICE;
    }
  }
  if (
    /평소|현재|업무|진행|일하|절차|방식|과정|어떻게|순서|흐름|지금은|어떤일|하시는일/.test(
      q,
    )
  ) {
    return ROUTINE;
  }
  if (/안녕|반갑/.test(q)) {
    return '안녕하세요. 오늘 출고분을 정리하고 있어요. 어디부터 말씀드릴까요?';
  }
  return '그 부분은 제가 바로 답하기 어렵네요. 주문을 확인하는 과정이나 최근에 곤란했던 일을 물어봐 주시겠어요?';
}
