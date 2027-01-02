import type {
  GenerationAction,
  GenerationDashboard,
  GenerationDetail,
} from '@project-c/contracts';

type Create = Extract<GenerationAction, { action: 'create' }>;

export function previewStorage() {
  try {
    return typeof window === 'undefined' ? undefined : window.sessionStorage;
  } catch {
    return undefined;
  }
}

/** 기존 생성 화면의 미리보기 모드. 탭을 떠나면 초기화하고 실제 생성기에는 요청하지 않는다. */
export function createGenerationPreview() {
  const jobs = new Map<string, GenerationDetail>();
  return {
    load(id?: string): GenerationDashboard | GenerationDetail | undefined {
      if (id) return jobs.get(id);
      return {
        health: {
          preview: true,
          online: true,
          fault: null,
          indexed: 0,
          revision: 1,
          automatic: false,
          publishing: false,
          stopped: false,
          validated: [],
          calls: 0,
          limit: 0,
        },
        sources: [],
        jobs: [...jobs.values()].reverse(),
      };
    },
    send(action: GenerationAction) {
      if (action.action === 'create') {
        jobs.set(action.key, example(action));
        return;
      }
      if (action.action === 'delete') {
        jobs.delete(action.id);
        return;
      }
      if (action.action === 'publish') {
        const item = jobs.get(action.id);
        if (item?.state === 'PASSED') {
          jobs.set(item.id, { ...item, state: 'PUBLISHED' });
          return;
        }
      }
      throw Error('테스트 계정에서는 예시 생성, 업로드, 삭제만 가능합니다.');
    },
  };
}

function example({
  assessment,
  kind,
  level,
  prompt,
  key,
}: Create): GenerationDetail {
  const [title, ...questions] =
    assessment === 'knowledge'
      ? [
          '고객 지원 챗봇의 검색 품질',
          '최신 문서를 우선 검색하려면 어떤 정보가 필요한가요?',
          '훈련 자료와 평가 자료를 어떻게 분리하나요?',
          '출처가 없는 답변의 비율은 어떻게 확인하나요?',
        ]
      : assessment === 'application'
        ? [
            '배송 지연 대응 순서 정하기',
            '지연 비율이 가장 높은 지역은 어디인가요?',
            '운영 기준과 다른 처리 기록을 찾아보세요.',
            '담당자에게 보내는 조치 계획을 적어 주세요.',
          ]
        : kind === 'audit'
          ? [
              '월말 반품 원장 검증',
              '중복과 누락을 어떻게 찾았나요?',
              '승인 내역과 금액을 대조하세요.',
              '정정 사유와 검증 결과를 적어 주세요.',
            ]
          : [
              '중복 결제 방지',
              '중복 요청을 어떻게 구분하나요?',
              '결제 처리를 구현하세요.',
              '동시 요청과 재시도 상황을 검증하세요.',
            ];
  return {
    id: key,
    previewSource: 'example',
    title,
    assessment,
    state: 'PASSED',
    revision: 1,
    error: null,
    published: null,
    created: new Date().toISOString(),
    prompt,
    parent: null,
    draft: {
      assessment,
      kind,
      candidate: {
        title,
        background: prompt,
        minutes: { 초급: 60, 중급: 90, 고급: 120 }[level],
        level,
        questions,
        rules: ['판단 근거와 검증 방법을 함께 제시하세요.'],
        submission: '답안과 확인 과정을 정리한 문서',
        materials: '화면 확인용 예시입니다.',
        columns: [],
        rows: [],
      },
      instructor: {
        example: '주어진 조건과 예외를 구분해 결론을 검증합니다.',
        answer: {},
        interview: [
          '어떤 가정을 했나요?',
          'AI의 답변을 어떻게 확인했나요?',
          '다시 한다면 무엇을 바꾸겠어요?',
        ],
        rubric: [
          ['이해도', 30, '조건 해석'],
          ['해결 과정', 40, '판단 근거'],
          ['검증', 30, '예외 확인'],
        ],
      },
      trace: [],
    },
    report: null,
  };
}
