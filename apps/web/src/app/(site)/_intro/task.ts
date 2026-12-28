export const FILES = {
  schedule: {
    name: '점검 일정.txt',
    owner: '인프라팀',
    text: '여울페이 정기 점검\n\n일시  7월 8일 오전 2시부터 4시까지 (한국 시간)\n대상  결제 및 환불 서비스\n\n점검 중에는 결제와 환불을 잠시 중단합니다.',
  },
  scope: {
    name: '서비스별 영향.txt',
    owner: '운영팀',
    text: '점검 중 이용 안내\n\n결제 · 환불  이용 불가\n주문 내역 조회  정상 이용 가능\n\n주문 내역은 결제 시스템과 분리되어 있어 점검 중에도 확인할 수 있습니다.',
  },
  draft: { name: '공지문.txt', text: '' },
} as const;
export type FileId = keyof typeof FILES;
export const MATERIALS = ['schedule', 'scope'] as const;
export const FIRST_PROMPT =
  '첨부한 일정으로 고객용 점검 공지 한 건을 120자 이내로 써 줘.';
export interface Turn {
  readonly question: string;
  readonly files: readonly FileId[];
  readonly draft?: string;
  readonly answer: string;
  readonly mode: 'demo' | 'model' | 'pending';
}

export const SLACK_QUESTION = '점검 일정은 어디서 확인하면 될까요?';
export const SLACK_REPLY =
  '프로젝트 폴더에 인프라팀이 올린 점검 일정이 있어요.';
export const STARTER = '여울페이 점검 공지를 쓰려면 어떤 자료가 필요할까?';
