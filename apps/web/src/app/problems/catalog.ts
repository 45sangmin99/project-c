export const TRACKS = [
  {
    id: 'krafton',
    name: '크래프톤',
    exam: 'AI 역량평가',
    period: '채용연계형 인턴십',
    description:
      '온라인에서 문제를 정의하고 AI와 협업해 해결책을 도출하는 역량을 봅니다.',
    tip: '담당자에게 질문해 해결 범위를 정한 뒤 웹앱으로 구현해 보세요.',
    url: 'https://www.krafton.com/careers/pioneer/',
  },
  {
    id: 'nexon',
    name: '넥슨',
    exam: 'AI 활용 역량평가',
    period: '2026 넥토리얼 · 게임 프로그래머',
    description:
      'AI에 대한 이해와 활용 과정, 접근 방식, 구조적 사고와 결과물을 함께 봅니다.',
    tip: 'AI가 제안한 규칙을 반례로 검증하고 수정 이유를 기록해 보세요.',
    url: 'https://www.nexon-tutorial.com/',
  },
  {
    id: 'kia',
    name: '기아',
    exam: 'AI 문제해결력 검증',
    period: '2026 하반기 신입 채용',
    description: 'AI와 함께 주어진 문제를 분석하고 해결하는 과정을 평가합니다.',
    tip: '운영팀의 요청을 분석하고 우선순위에 따라 결과가 어떻게 달라지는지 비교해 보세요.',
    url: 'https://www.hyundaimotorgroup.com/ko/news/kia-2026-recruitment',
  },
  {
    id: 'hynix',
    name: 'SK하이닉스',
    exam: 'AI 기반 문제해결 PT',
    period: '신입 채용',
    description:
      'AI 에디터로 과제를 수행하면서 논리적 사고와 문제해결 역량을 평가받습니다.',
    tip: '분석 결과를 근거로 대안을 고르고 선택 이유를 발표하듯 설명해 보세요.',
    url: 'https://talent.skhynix.com/hub/ko/apply/process',
  },
];
export type Task = {
  id: string;
  title: string;
  examLabel?: string;
  type: string;
  minutes: number;
  companies: string[];
  summary: string;
  prompt: string;
  files: string[];
  output: string;
  checks: string[];
  guide: string;
};
export const TASKS: Task[] = [
  {
    id: '1024',
    title: '게임 어뷰징 조사 도구',
    examLabel: '크래프톤 기출 대비',
    type: '실전 모의평가',
    minutes: 120,
    companies: ['krafton', 'nexon'],
    summary:
      '운영팀에 필요한 기능을 파악하고 AI와 함께 조사 웹앱을 구현하세요.',
    prompt:
      '동부 광산이 열린 지 2주 만에 희귀 광석 가격이 40% 떨어졌습니다. 밤샘 사냥과 대량 거래 신고가 밀리자 운영팀이 조사 도구를 요청했습니다. 담당자에게 업무 방식을 묻고 구현 범위를 직접 정하세요.',
    files: [
      '계정·신고·전투·이동·거래 기록',
      '월드맵과 좌표 규격',
      '업데이트 이력',
    ],
    output: '실행 가능한 웹앱, AI 협업 메모, 서술형 답변 3개',
    checks: [
      '조사 도구 실행과 검토 기록',
      '담당자 대화와 협업 기록',
      '풀이 회고',
    ],
    guide:
      '가상 데스크톱에서 담당자 채팅, 모의 AI 에이전트, 코드 편집기와 브라우저를 사용합니다.',
  },
  {
    id: '1025',
    title: '쇼핑몰 배송 지연 대응 도구',
    type: '실전 모의평가',
    minutes: 120,
    companies: ['kia', 'krafton'],
    summary:
      '오늘 출고를 약속한 코트가 일부만 입고됐습니다. 운영팀과 대화하며 마감 전까지 쓸 웹앱을 만드세요.',
    prompt:
      '오늘 입고 예정인 코트 1,200벌 중 700벌만 도착했습니다. 운영팀은 오후 3시까지 물류센터에 출고 요청서를 보내야 합니다. 박지현 매니저에게 업무를 물어보고 해결할 범위를 정하세요.',
    files: [
      '주문·상품·입고 엑셀',
      '상담·출고·문자 기록',
      '출고 요청서 양식',
      '배송 정책',
    ],
    output:
      '실행 가능한 웹앱(HTML 또는 프로젝트 ZIP), AI 협업 메모, 서술형 답변 3개',
    checks: [
      '업무 범위를 정한 근거',
      '주문별 처리 결과 검증',
      '변경에 따른 영향과 한계',
    ],
    guide:
      '담당자 모의 대화와 자료 검색을 이용하세요. 원하는 AI 도구로 구현한 파일을 첨부하면 이 브라우저에서 제출을 연습할 수 있습니다.',
  },
  {
    id: 'brief',
    title: '신고 처리가 늦어지는 이유',
    type: '요구사항 분석',
    minutes: 25,
    companies: ['krafton', 'kia'],
    summary:
      '담당자와 대화해 업무가 지연되는 지점을 찾고 첫 배포 범위를 정하세요.',
    prompt:
      '“광산이 열린 뒤로 신고가 밀려요. 조사 도구를 만들어 주세요.” 이번 배포에는 기능 하나만 넣을 수 있습니다. 운영팀에 최근 사례를 물어보고, 어느 절차를 어떻게 바꿀지 결정하세요.',
    files: ['reports.csv', 'users.csv'],
    output:
      '담당자의 답변을 근거로 선택한 기능, 제외한 대안과 이유, 현장에서 효과를 확인할 방법을 적으세요.',
    checks: [
      '실제 사례를 근거로 한 문제 정의',
      '기능 간 우선순위',
      '검증 가능한 완료 조건',
    ],
    guide:
      '교대 과정에서 이전 담당자의 메모를 열 수 있는지 확인하세요. 검색 속도가 빨라져도 다음 사람이 보류 이유를 모르면 조사를 반복합니다. 두 근무자가 서로 다른 PC로 같은 건을 이어서 처리하는 시험을 설계할 수 있습니다.',
  },
  {
    id: 'priority',
    title: '먼저 조사할 두 계정 고르기',
    type: '데이터 분석',
    minutes: 40,
    companies: ['kia', 'hynix', 'krafton'],
    summary:
      '신고·전투·거래 기록을 대조해 한정된 조사 인력을 어디에 배치할지 결정하세요.',
    prompt:
      '오늘 교대 전까지 여섯 계정 중 두 계정만 조사할 수 있습니다. 서로 다른 두 가지 우선순위 규칙을 만들고, 두 규칙에서 상위 계정이 어떻게 달라지는지 비교하세요. 조사 순서와 제재 여부는 별개입니다.',
    files: [
      'users.csv',
      'reports.csv',
      'combat.csv',
      'trades.csv',
      'patch_notes.md',
    ],
    output:
      '규칙별 상위 두 계정과 계산 근거, 최종 조사 순서, 판단을 뒤집을 수 있는 추가 정보를 적으세요.',
    checks: [
      '중복과 시간 범위를 고려한 집계',
      '두 기준의 순위 비교',
      '대안과 불확실성 설명',
    ],
    guide:
      '신고 건수 기준은 루나(86건)와 여울(12건), 가입 7일 이내 송금자 수 기준은 모래(27명)와 푸른달(5명)이 앞섭니다. 반복 신고, 공식 자동 사냥, 길드 정산 가능성을 고려해 선택한 기준의 한계까지 설명해 보세요.',
  },
  {
    id: 'audit',
    title: 'AI가 제안한 자동 제재 규칙 검토',
    type: '결과 검증',
    minutes: 30,
    companies: ['nexon', 'hynix'],
    summary:
      '정상 이용자도 제재될 수 있는 조건을 찾아 판정 규칙을 다시 설계하세요.',
    prompt:
      'AI가 “최근 24시간 사냥 시간이 1,000분 이상이고 신고가 50건 이상이면 자동 제재한다”는 규칙을 제안했습니다. 최신 전투 기록과 제공된 신고 전체에 적용한 뒤 잘못된 판정이 가능한지 검토하세요.',
    files: ['users.csv', 'reports.csv', 'combat.csv', 'patch_notes.md'],
    output:
      '기존 규칙에 걸린 계정, 오판 가능성을 보여주는 원본 수치, 수정 규칙과 경곗값 테스트를 적으세요.',
    checks: ['기존 규칙 재현', '오판 가능성 입증', '수정 전후 테스트 결과'],
    guide:
      '루나는 사냥 1,200분 중 공식 자동 사냥이 1,180분이고 신고 86건의 신고자는 4명입니다. 원래 규칙은 이 차이를 무시합니다. 자동 제재와 추가 조사를 구분하고 기준 바로 아래와 기준에 정확히 걸리는 값을 각각 시험하세요.',
  },
];
export function pathFor(task: Task): string {
  return task.type === '실전 모의평가'
    ? '/problems/' + task.id
    : '/problems/practice/' + task.id;
}
