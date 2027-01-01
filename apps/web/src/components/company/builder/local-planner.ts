import {
  SKILLS,
  type Assessment,
  type Criterion,
  type Expectation,
  type GeneratedProblem,
  type modelProposalSchema,
  type Skill,
} from '@project-c/contracts';

// 예시 모드에서는 외부로 입력을 보내지 않는다. 실제 제안 모델을 연결할 때도
// 완성된 문제와 기준은 같은 Assessment 형식으로 빌더에 넘긴다.
interface Brief {
  readonly title: string;
  readonly output?: string;
  readonly situation: string;
  readonly requirement: string;
  readonly expected: string;
  readonly source: string;
  readonly suggestion: string;
  readonly checks: NonNullable<GeneratedProblem['checks']>;
}

// 기업 시연에서는 공고의 업무 범위와 인재상에서 확인할 행동을 함께 사용한다.
function roleBrief(assessment: Assessment): Brief | undefined {
  const { jobRole, idealCandidate, jobDescription = '' } = assessment;
  if (!/주문|결제/.test(jobDescription)) return;
  if (/디자이너|디자인|UX|UI/i.test(jobRole)) {
    if (
      !/컴포넌트|디자인 시스템|개발 제약|접근성/.test(idealCandidate) ||
      /관찰|사용성/.test(idealCandidate)
    )
      return;
    return {
      title: '주문서 결제 버튼의 상태 설계',
      situation:
        '쿠폰 변경 중에도 결제 버튼이 활성화되어 이전 금액으로 결제가 접수됩니다. 재계산 중, 실패, 완료 상태의 버튼과 안내 문구를 설계하고 개발자가 구현할 수 있도록 상태 전환 조건을 작성하세요.',
      output: '상태별 화면과 전환 명세',
      requirement: '금액 재계산 중 결제 방지와 실패 후 복구 흐름',
      expected:
        '재계산 중에는 결제를 막고 진행 상황을 알려야 합니다. 실패하면 재시도가 가능해야 하며 새 금액을 확인한 뒤 결제할 수 있어야 합니다.',
      source:
        '상태,금액,결제 가능 여부\n변경 전,35000,가능\n재계산 중,35000,가능\n실패,35000,가능\n완료,32000,가능',
      suggestion:
        '진행 중에는 버튼 색만 연하게 바꾸고 실패하면 이전 금액으로 결제를 계속 허용합니다.',
      checks: [
        { label: '재계산 중 결제 차단', alternatives: ['차단', '비활성'] },
        { label: '진행 상태 안내', alternatives: ['진행 중', '계산 중'] },
        { label: '실패 복구', alternatives: ['재시도', '다시 시도'] },
        { label: '금액 확인', alternatives: ['32000', '32,000'] },
      ],
    };
  }
  if (!/개발|엔지니어|백엔드|프론트/.test(jobRole)) return;
  if (/모호|불명확|구체화|요구사항|문제 정의/.test(idealCandidate))
    return {
      title: '재결제와 중복 주문의 기준 정하기',
      situation:
        '운영팀은 같은 결제를 두 번 받지 말라고 요청했고, 고객센터는 결제 실패 직후 다시 시도할 수 있어야 한다고 합니다. 기록만으로 판단 가능한 요청과 추가 확인이 필요한 요청을 구분하고, 개발팀과 합의할 처리 규칙을 작성하세요.',
      output: '결제 정책 결정표와 미확정 사항',
      requirement: '재시도·별도 주문·승인 미확정 요청의 처리 규칙 구분',
      expected:
        '주문 A는 승인 내역 확인 전 재청구를 보류하고, 별도 주문 B는 허용합니다. 승인 거절이 확정된 C는 재시도할 수 있어야 합니다.',
      source:
        '주문,고객,금액,직전 응답\nA,12,10000,시간 초과\nB,12,10000,첫 요청\nC,42,20000,승인 거절',
      suggestion:
        '같은 고객이 같은 금액을 5분 이내에 결제하면 전부 중복으로 처리합니다.',
      checks: [
        {
          label: '주문 단위 식별',
          alternatives: ['주문 번호', '주문 ID', '주문별'],
        },
        { label: '승인 조회', alternatives: ['조회', '승인 확인'] },
        { label: '별도 주문 허용', alternatives: ['별도', '정상 처리'] },
        { label: '거절 후 재시도', alternatives: ['재시도', '다시 결제'] },
      ],
    };
  if (/빠르게|빠른|신속|프로토타입|MVP|최소 기능/i.test(idealCandidate))
    return {
      title: '결제 장애 대응 도구의 첫 버전 구현',
      situation:
        '정산팀이 오늘 처리할 승인 미확정 주문을 수작업으로 추립니다. 입력 파일을 읽어 확인이 필요한 주문 번호와 금액만 출력하는 실행 가능한 도구를 만들고, 이번 버전에서 제외한 기능을 적으세요.',
      output: '실행 가능한 도구와 실행 방법',
      requirement: '중복을 제거하고 최종 승인 상태가 미확정인 주문만 출력',
      expected:
        'A는 최종 승인되었으므로 제외합니다. B는 한 번만 출력하며 합계는 18,000원입니다.',
      source:
        '주문,시각,금액,상태\nA,10:00,10000,미확정\nB,10:01,18000,미확정\nA,10:02,10000,승인\nB,10:03,18000,미확정',
      suggestion:
        '미확정 행을 전부 더한 결과는 46,000원입니다. 먼저 대시보드와 로그인 기능부터 구현하세요.',
      checks: [
        { label: '실행 방법', alternatives: ['실행', '사용법'] },
        { label: '최종 상태 반영', alternatives: ['최종', '최신'] },
        { label: '중복 제거', alternatives: ['중복', '한 번'] },
        { label: '합계', alternatives: ['18000', '18,000'] },
      ],
    };
}
function createBrief(role: string, focus: Skill[], description = ''): Brief {
  if (/마케|광고|marketing|그로스|퍼포먼스/i.test(role)) {
    if (focus.includes('리소스 활용') && !focus.includes('검증')) {
      return {
        title: '한정된 예산으로 광고 실험 설계',
        situation:
          '예산 300만 원 안에서 두 채널을 동시에 시험하세요. 최소 집행액과 측정 비용을 포함한 계획을 제시하세요.',
        requirement: '측정 비용을 포함해 예산 300만 원 이내로 배정',
        expected:
          '측정 비용 30만 원을 제외한 집행 한도는 270만 원이다. 검색 최소 150만 원과 소셜 최소 120만 원을 각각 배정하면 된다.',
        source: '항목,필수 비용(만원)\n검색,150\n소셜,120\n성과 측정,30',
        suggestion:
          '두 채널을 비교하려면 검색과 소셜 모두 150만 원씩 배정하는 것이 좋습니다.',
        checks: [
          { label: '검색 예산', alternatives: ['150만', '1,500,000'] },
          { label: '소셜 예산', alternatives: ['120만', '1,200,000'] },
          { label: '측정 비용', alternatives: ['30만', '300,000'] },
          { label: '총예산', alternatives: ['300만', '3,000,000'] },
        ],
      };
    }
    return {
      title: '광고 성과 검토와 예산 재배분',
      situation:
        'AI가 집계한 전환 수를 검토하고 다음 달 광고 예산을 채널별로 배분하세요.',
      requirement: '총예산 1,000만 원 유지',
      expected:
        '재전송 8건을 제외하면 전환은 120건이다. 채널별 예산 합계는 1,000만 원이다.',
      source: [
        '주문ID,채널',
        ...Array.from(
          { length: 128 },
          (_, i) => `ORD-${(i % 120) + 1},${i % 3 === 0 ? '소셜' : '검색'}`,
        ),
      ].join('\n'),
      checks: [
        {
          label: '중복 제외 전환 수',
          alternatives: ['120건', '120개', '120회'],
        },
        { label: '중복 건수', alternatives: ['8건', '8개', '8회'] },
        { label: '총예산', alternatives: ['1000만', '1천만', '10,000,000'] },
        { label: '채널 구분', alternatives: ['소셜', 'SNS', '검색'] },
      ],
      suggestion:
        '전환은 총 128건입니다. 검색에 800만 원, 소셜에 300만 원을 쓰는 안을 제안합니다. 같은 주문 번호의 행은 재전송 기록입니다.',
    };
  }
  if (
    /엔지니어|개발|백엔드|프론트|engineer|developer|QA|소프트웨어/i.test(role)
  ) {
    return {
      title: '중복 결제 방지 로직 검토',
      situation:
        '결제 요청 재전송 시 중복 청구가 발생합니다. AI가 제안한 처리 로직의 결함을 찾고 수정안과 검증 사례를 작성하세요.',
      requirement: '동일한 주문의 중복 청구 방지',
      expected:
        '주문 A의 두 요청을 한 번만 처리하고 같은 고객이 보낸 다른 주문 B는 정상 처리해야 한다.',
      source:
        '주문,고객,금액,요청시각\nA,12,10000,10:00\nA,12,10000,10:01\nB,12,10000,10:02',
      checks: [
        {
          label: '중복 방지 기준',
          alternatives: ['주문id', '주문번호', '주문키', '주문별', '주문단위'],
        },
        { label: '주문 A 중복 차단', alternatives: ['한번', '1회', '1번'] },
        {
          label: '주문 B 정상 처리',
          alternatives: ['주문B', 'B주문', '별도주문'],
        },
        {
          label: '동시 요청 처리',
          alternatives: ['동시', '원자', '트랜잭션', '잠금', 'unique', '멱등'],
        },
      ],
      suggestion:
        '이미 결제한 고객 번호면 모든 요청을 거부합니다. 매번 고객 목록을 읽은 후 결제하고 고객 번호를 추가합니다.',
    };
  }
  if (/디자인|디자이너|UX|UI|프로덕트|기획|PM|designer/i.test(role)) {
    if (/주문서/.test(description) && /배송비|쿠폰/.test(description)) {
      return {
        title: '모바일 주문서의 결제 이탈 개선',
        situation:
          '모바일 주문서에서 배송지를 바꾸면 적용 가능한 쿠폰과 배송비가 달라집니다. 고객 의견과 단계별 이탈률을 근거로 먼저 개선할 화면을 정하고, 변경 전후 결제 금액을 어떻게 안내할지 제안하세요.',
        requirement:
          '개선할 화면 한 곳과 금액 변경 시의 화면 상태, 사용성 테스트 방법 제시',
        expected:
          '최종 금액 확인 단계의 이탈률은 30%로 가장 높습니다. 주소 변경 시 쿠폰 해제 사유와 배송비 차액을 표시하고 고객이 최종 금액을 정확히 예측하는지 확인합니다.',
        source:
          '단계,시작,완료,고객 의견\n배송지 입력,500,450,저장된 주소가 많아요\n쿠폰 선택,450,400,쿠폰 조건이 복잡해요\n최종 금액 확인,400,280,주소를 바꾸니 쿠폰이 풀리고 배송비까지 달라져요',
        suggestion:
          '쿠폰 선택 단계의 이탈률이 가장 높습니다. 쿠폰을 자동 적용하고 배송비는 결제 후에 안내하세요.',
        checks: [
          { label: '이탈 구간 검증', alternatives: ['30%', '30퍼센트'] },
          {
            label: '쿠폰 해제 사유',
            alternatives: ['해제', '쿠폰 조건', '적용 불가'],
          },
          {
            label: '결제 전 차액 안내',
            alternatives: ['배송비', '차액', '금액 변화'],
          },
          {
            label: '사용자 검증',
            alternatives: ['사용성', '테스트', '완료율', '결제 전환율'],
          },
        ],
      };
    }
    return {
      title: '가입 단계 개선안 검토',
      situation:
        '가입 단계별 이탈과 사용자 의견을 대조하고 이번 주에 바꿀 화면과 효과를 확인할 방법을 제안하세요.',
      requirement: '개선 대상 화면 한 개 선정',
      expected:
        '인증 단계에서 60명 중 30명(50%)이 이탈했다. 뒤로 가면 입력값이 사라지는 문제를 고려해야 한다.',
      source:
        '단계,시작,완료,사용자 의견\n약관,100,90,문장이 길어요\n프로필,90,60,질문이 많아요\n인증,60,30,뒤로 가면 값이 사라져요',
      checks: [
        { label: '인증 단계', alternatives: ['인증'] },
        { label: '이탈 비율', alternatives: ['50%', '절반', '반수'] },
        {
          label: '입력 유실',
          alternatives: ['유실', '사라', '초기화', '입력값', '보존'],
        },
        {
          label: '개선 효과 확인',
          alternatives: ['완료율', '전환율', '이탈률', '이탈율'],
        },
      ],
      suggestion:
        '프로필에서 이탈 인원이 가장 많습니다. 프로필과 약관 두 화면을 함께 개편하세요.',
    };
  }
  if (/영업|세일즈|CS|고객|지원팀|sales/i.test(role)) {
    return {
      title: '고객 요청 우선순위 조정',
      situation:
        '고객 문의를 분류한 AI 초안을 확인하고 당일 처리할 요청과 고객 안내문을 작성하세요.',
      requirement: '기한 내 긴급 문의 처리',
      expected:
        'A와 C가 같은 문의다. 마감이 오늘인 B는 신규 고객이라도 긴급으로 분류한다.',
      source:
        '코드,고객,요청,마감\nA,기존,계약 변경,내일\nB,신규,접속 장애,오늘\nC,기존,계약 변경 재전송,내일',
      checks: [
        { label: '중복 문의', alternatives: ['재전송', '중복', '동일문의'] },
        { label: '긴급 문의', alternatives: ['접속장애', '접속오류'] },
        { label: '고객 구분', alternatives: ['신규', '새고객'] },
        { label: '당일 처리', alternatives: ['오늘', '당일', '금일'] },
      ],
      suggestion:
        '가장 많이 접수된 계약 변경을 오늘 처리하고 나머지는 다음 주에 처리합니다.',
    };
  }
  return {
    title: `${role} 업무 일정 재설계`,
    situation: `${role} 담당자로서 AI가 제시한 업무 순서와 예상 시간을 점검하고 오늘 안에 마무리할 작업 계획을 세우세요.`,
    requirement: '가용 시간 안에 선행 조건 충족',
    expected:
      '오늘 6시간 동안 원본 확인과 결과 검토에 5시간을 써야 한다. 자료 정리는 내일로 옮긴다.',
    source:
      '업무,소요 시간,마감,선행 작업\n원본 확인,2시간,오늘,없음\n결과 검토,3시간,오늘,원본 확인\n자료 정리,2시간,내일,없음',
    checks: [
      { label: '원본 작업', alternatives: ['원본확인', '원본검토'] },
      { label: '검토 작업', alternatives: ['결과검토', '결과확인'] },
      { label: '총 소요 시간', alternatives: ['5시간', '다섯시간', '300분'] },
      { label: '자료 정리 이관', alternatives: ['내일', '익일', '다음날'] },
    ],
    suggestion:
      '오늘 가능한 시간은 6시간입니다. 자료 정리, 결과 검토, 원본 확인 순으로 모두 완료할 수 있습니다.',
  };
}

function createFollowUp(role: string): Brief {
  return {
    title: `${role} 인수인계와 변경 요청 대응`,
    situation:
      '두 부서가 서로 다른 마감을 요청했습니다. 가장 최근의 변경 사항을 반영해 작업 순서를 정하고 동료에게 인수인계하세요.',
    requirement: '최종 합의한 마감 준수',
    expected:
      '10시 변경 요청이 9시 요청보다 우선한다. 12시까지 검토본을 보내고 승인 후 17시에 최종본을 배포한다.',
    source:
      '시각,요청자,내용\n09:00,운영팀,11시 최종본 배포\n10:00,양 팀 합의,기존 요청 취소 후 12시 검토본 공유\n10:10,운영팀,검토본 승인 후 17시 최종본 배포',
    checks: [
      { label: '변경 적용', alternatives: ['10시', '10:00', '열시'] },
      { label: '검토본 공유', alternatives: ['12시', '정오', '12:00'] },
      { label: '승인 선행', alternatives: ['승인', '결재'] },
      { label: '최종 배포', alternatives: ['17시', '17:00', '오후5시'] },
    ],
    suggestion: '오전 11시에 최종본을 먼저 배포하고 오후에 승인을 받겠습니다.',
  };
}

const SIGNALS: Record<Skill, RegExp> = {
  검증: /검증|확인|정확|오류|꼼꼼|테스트|점검|대조|의심|비판|신뢰|장애|재현|안정성|예외/,
  소통: /소통|설명|전달|협업|공유|질문|커뮤니케이션|설득|고객/,
  설계: /설계|계획|체계|분해|구조|기획|우선순위|정의|모호|불명확|구체화|요구사항|전환 조건/,
  '리소스 활용':
    /자원|도구|시간|효율|활용|비용|제한|빠르|빠른|신속|리소스|최소 기능|프로토타입/,
  이해도: /이해|원리|원인|맥락|한계|논리|추론/,
  결과물: /완성|성과|산출|결과|달성|품질|납기|구현|컴포넌트|디자인 시스템/,
};

interface SkillGuide {
  readonly name: string;
  readonly axis: Criterion['axis'];
  readonly checkpoints: readonly string[];
}

const GUIDES: Record<Skill, SkillGuide> = {
  설계: {
    name: '작업 계획 제시',
    axis: '의도',
    checkpoints: ['목표 정의', '제약 식별', '작업 순서 결정', '검증 방법 제시'],
  },
  결과물: {
    name: '필수 조건 충족',
    axis: '기술',
    checkpoints: [
      '제출 형식 준수',
      '원본 정보 반영',
      '제약 충족',
      '예외 조건 충족',
    ],
  },
  '리소스 활용': {
    name: '자료와 AI 활용 근거 제시',
    axis: '의도',
    checkpoints: [
      '관련 자료 선택',
      '선택 근거 제시',
      'AI 위임 범위 설정',
      '도구 출력을 판단에 활용',
    ],
  },
  이해도: {
    name: '결정의 근거와 한계 설명',
    axis: '인지',
    checkpoints: [
      '결정 요약',
      '원리 설명',
      '한계 진단',
      '조건 변경 시 결과 예측',
    ],
  },
  검증: {
    name: 'AI 초안의 오류 확인과 재검증',
    axis: '의도',
    checkpoints: [
      '검증 기준 설정',
      '원본 대조',
      '불일치 원인 확인',
      '수정 후 재확인',
    ],
  },
  소통: {
    name: '담당자에게 판단 근거 전달',
    axis: '의도',
    checkpoints: [
      '수신자에 맞는 표현',
      '변경 내용 전달',
      '결정 이유 설명',
      '다음 행동 제시',
    ],
  },
};

function recommendSkills(assessment: Assessment): Skill[] {
  const matches = SKILLS.filter((skill) =>
    SIGNALS[skill].test(assessment.idealCandidate),
  );
  if (matches.length > 0) {
    return matches;
  }
  return /마케|영업|지원/.test(assessment.jobRole)
    ? ['검증', '소통']
    : ['설계', '검증'];
}

function createExpectations(
  assessment: Assessment,
  focus: Skill[],
): Expectation[] {
  const phrases = assessment.idealCandidate
    .split(/[,，.\n]|(?:하고|하며|해서)\s+/)
    .map((text) => text.trim())
    .filter(Boolean);
  return focus.map((skill) => ({
    id: `expect-${SKILLS.indexOf(skill)}`,
    description:
      phrases.find((text) => SIGNALS[skill].test(text)) ?? GUIDES[skill].name,
    skills: [skill],
    reasoning: GUIDES[skill].checkpoints.join(' → '),
  }));
}

function createCriteria(
  assessment: Assessment,
  brief: Pick<Brief, 'checks' | 'requirement' | 'expected'>,
  id: string,
): Criterion[] {
  return SKILLS.map((skill, index) => {
    const guide = GUIDES[skill];
    const isResult = skill === '결과물';
    const checkpoints = isResult
      ? brief.checks.map((check) => check.label)
      : guide.checkpoints;
    return {
      id: `${id}-criterion-${index}`,
      name: isResult ? brief.requirement : guide.name,
      description: isResult ? brief.expected : guide.checkpoints.join(' · '),
      axis: guide.axis,
      skill,
      gate: isResult ? 'functional' : 'quality',
      expectationIds: assessment.expectations
        .filter((exp) => exp.skills.includes(skill))
        .map((exp) => exp.id),
      maxPoints: assessment.weights[skill],
      scoringGuide: `충족한 기준 하나당 25%를 인정합니다. ${checkpoints.join(' / ')}`,
      isMandatory: isResult || assessment.focusSkills.includes(skill),
      minimumPassRate: isResult ? 100 : 50,
    };
  });
}

const WORK_CONTEXT: Record<Skill, string> = {
  설계: '업무가 여러 사람에게 나뉘어 있습니다. 첫 단계로 선행 작업과 의존 관계를 정리하세요.',
  결과물:
    '오늘 회의에 바로 쓸 수 있도록 정정한 최종안과 변경 전후의 차이를 남기세요.',
  '리소스 활용':
    '가용 인원은 한 명이며 분석 도구를 한 가지만 쓸 수 있습니다. 자료 선택과 AI에 맡길 범위를 정하세요.',
  이해도:
    '팀이 다른 조건에서도 같은 방식을 쓸지 검토 중입니다. 판단의 전제와 예외를 설명하세요.',
  검증: '팀에서 AI 수치와 원본이 다르다는 제보를 받았습니다. 오류의 원인과 수정 결과를 확인하세요.',
  소통: '다른 부서가 결정 이유를 요청했습니다. 비전문가도 이해할 수 있도록 근거와 다음 행동을 안내하세요.',
};

// 새 버전은 직전 설정을 이어받되 문제와 하위 항목은 새 평가에 귀속한다.
export function prepareDraft(input: Assessment): Assessment {
  if (input.step !== 1 || input.problems.length === 0) {
    return input;
  }
  function rekey(problem: GeneratedProblem): GeneratedProblem {
    const slot = problem.id.match(/-problem-(\d+)$/)?.[1];
    if (!slot) {
      return problem;
    }
    const id = `${input.id}-v${input.version}-problem-${slot}`;
    return {
      ...problem,
      id,
      criteria: problem.criteria.map((criterion) => ({
        ...criterion,
        id: `${id}-criterion-${SKILLS.indexOf(criterion.skill)}`,
      })),
    };
  }
  return {
    ...input,
    problems: input.problems.map(rekey),
    unselectedProblems: input.unselectedProblems?.map(rekey),
  };
}

export function proposeProblems(assessment: Assessment): GeneratedProblem[] {
  const job = assessment.jobRole.trim();
  const profile = assessment.expectations.flatMap((item) => item.skills);
  return [
    roleBrief(assessment) ??
      createBrief(job, profile, assessment.jobDescription),
    createFollowUp(job),
  ].map((brief, index) => {
    const id = `${assessment.id}-v${assessment.version}-problem-${index + 1}`;
    const focus = assessment.focusSkills.map((skill) => WORK_CONTEXT[skill]);
    const behavior = assessment.focusSkills
      .map((skill) => GUIDES[skill].name)
      .join(' · ');
    const briefNote = [
      `직무 · ${job}`,
      `업무 목표 · ${behavior}`,
      ...focus,
    ].join('\n');
    return {
      id,
      source: 'example',
      title: brief.title,
      scenario: [brief.situation, ...focus].join(' '),
      instructions: `AI 초안과 원본을 대조하고 담당자 요청에 맞춰 작성하세요. 과제에 포함할 내용은 다음과 같습니다.\n${behavior}`,
      resources: [
        { name: '업무 원본.csv', content: brief.source },
        { name: 'AI 제안.txt', content: brief.suggestion },
        { name: '담당자 요청.txt', content: briefNote },
      ],
      hiddenConditions: [brief.expected],
      checks: brief.checks,
      deliverables: [
        index === 0 ? (brief.output ?? '최종 제안서') : '인수인계 메일',
        '판단 근거와 검토 기록',
      ],
      criteria: createCriteria(assessment, brief, id),
      estimatedMinutes: index === 0 ? 55 : 25,
    };
  });
}

// 홀수 배점은 앞 문제부터 1점씩 더 준다. 1점을 두 문제에 나눌 때는 각 0.5점.
export function allocatePoints(
  problems: GeneratedProblem[],
  weights: Assessment['weights'],
): GeneratedProblem[] {
  return problems.map((problem, index) => ({
    ...problem,
    criteria: problem.criteria
      .filter((criterion) => weights[criterion.skill] > 0)
      .map((criterion) => {
        const points = weights[criterion.skill];
        const count = problems.length;
        const maxPoints =
          points < count
            ? points / count
            : Math.floor(points / count) + Number(index < points % count);
        return { ...criterion, maxPoints };
      }),
  }));
}

export function suggestAssessment(
  assessment: Assessment,
  model?: ReturnType<typeof modelProposalSchema.parse>,
): Assessment {
  const focusSkills = model?.focusSkills ?? recommendSkills(assessment);
  const weights: Assessment['weights'] = {
    설계: 10,
    결과물: 10,
    '리소스 활용': 10,
    이해도: 10,
    검증: 10,
    소통: 10,
  };
  focusSkills.forEach((skill, i) => {
    weights[skill] +=
      Math.floor(40 / focusSkills.length) + Number(i < 40 % focusSkills.length);
  });
  const proposal: Assessment = {
    ...assessment,
    title: assessment.title.trim() || `${assessment.jobRole.trim()} 직무 평가`,
    expectations: createExpectations(assessment, focusSkills),
    focusSkills,
    weights,
    step: 2,
  };
  const problem = model
    ? modelProblem(
        proposal,
        model,
        `${assessment.id}-v${assessment.version}-problem-1`,
      )
    : proposeProblems(proposal)[0];
  return { ...proposal, problems: [problem], unselectedProblems: undefined };
}

type Proposal = ReturnType<typeof modelProposalSchema.parse>;

function modelProblem(
  assessment: Assessment,
  model: Proposal,
  id: string,
): GeneratedProblem {
  const { focusSkills: _skills, ...fields } = model;
  return {
    ...fields,
    id,
    source: 'model',
    criteria: createCriteria(
      assessment,
      {
        requirement: model.requirement,
        checks: model.checks,
        expected: model.hiddenConditions.join(' · '),
      },
      id,
    ),
  };
}

// 수정할 때 다른 문제와 담당자가 조정한 배점은 유지하고, 해당 문제의 검사 항목만 다시 만든다.
export function replaceProblem(
  assessment: Assessment,
  problemId: string,
  model: Proposal,
): Assessment {
  const problems = assessment.problems.map((p) =>
    p.id === problemId ? modelProblem(assessment, model, p.id) : p,
  );
  return {
    ...assessment,
    problems: allocatePoints(problems, assessment.weights),
  };
}

export function refineProblem(
  problem: GeneratedProblem,
  request: string,
): GeneratedProblem {
  const change = request.trim();
  const duration = change.match(/(\d{1,3})\s*분/);
  const output = /메일|이메일/.test(change)
    ? '업무 메일'
    : /보고서/.test(change)
      ? '업무 보고서'
      : /제안서/.test(change)
        ? '제안서'
        : problem.deliverables[0];
  return {
    ...problem,
    estimatedMinutes:
      duration && Number(duration[1]) > 0
        ? Number(duration[1])
        : problem.estimatedMinutes,
    scenario: `${problem.scenario}\n${change}`,
    resources: problem.resources.map((resource) =>
      problem.source !== 'model' && resource.name === '담당자 요청.txt'
        ? { ...resource, content: `${resource.content}\n추가 요청 · ${change}` }
        : resource,
    ),
    deliverables: [output, ...problem.deliverables.slice(1)],
  };
}

// 이전에 0점으로 제외했던 항목을 되살릴 때는 원래 제안의 기준을 다시 사용한다.
export function revisePlan(
  assessment: Assessment,
  weights: Assessment['weights'],
): Assessment {
  const next = { ...assessment, weights };
  const focusSkills = SKILLS.filter(
    (skill) =>
      weights[skill] === Math.max(...Object.values(weights)) ||
      (weights[skill] > 0 &&
        assessment.expectations.some((item) => item.skills.includes(skill))),
  );
  const suggested = proposeProblems({ ...next, focusSkills });
  const problems = assessment.problems.map((problem) => {
    if (problem.source === 'model' && problem.checks) {
      // 배점을 0으로 내렸다 복원해도 모델의 원문과 채점 단서를 그대로 사용한다.
      const baseline = createCriteria(
        { ...next, focusSkills },
        {
          requirement: problem.requirement ?? GUIDES.결과물.name,
          expected: problem.hiddenConditions.join(' · '),
          checks: problem.checks,
        },
        problem.id,
      );
      const criteria = baseline.map(
        (criterion) =>
          problem.criteria.find((item) => item.id === criterion.id) ??
          criterion,
      );
      return { ...problem, criteria };
    }
    const original = suggested.find((item) => item.id === problem.id);
    if (!original) {
      return problem;
    }
    const criteria = original.criteria.map(
      (criterion) =>
        problem.criteria.find((item) => item.id === criterion.id) ?? criterion,
    );
    const extraRequests = problem.scenario.split('\n').slice(1);
    return {
      ...problem,
      scenario: [original.scenario, ...extraRequests].join('\n'),
      instructions: original.instructions,
      resources: problem.resources.map((resource) =>
        resource.name === '담당자 요청.txt'
          ? {
              ...resource,
              content: [
                original.resources[2].content,
                ...extraRequests.map((text) => `추가 요청 · ${text}`),
              ].join('\n'),
            }
          : resource,
      ),
      criteria,
    };
  });
  return { ...next, focusSkills, problems: allocatePoints(problems, weights) };
}

// 저장한 제안은 단계 이동과 초안 복원 뒤에도 우선한다. 선택을 해제한 모델 제안이
// 같은 번호의 로컬 예시로 교체되지 않게 한다.
export function remainingOptions(assessment: Assessment): GeneratedProblem[] {
  return proposeProblems(assessment)
    .filter(
      (option) =>
        !assessment.problems.some((problem) => problem.id === option.id),
    )
    .map(
      (option) =>
        assessment.unselectedProblems?.find((item) => item.id === option.id) ??
        option,
    );
}

export function toggleProblem(
  assessment: Assessment,
  problem: GeneratedProblem,
): Assessment {
  const selected = assessment.problems.some((item) => item.id === problem.id);
  if (selected && assessment.problems.length === 1) {
    return assessment;
  }
  const optional = assessment.unselectedProblems ?? [];
  const problems = selected
    ? assessment.problems.filter((item) => item.id !== problem.id)
    : [...assessment.problems, problem].sort((a, b) =>
        a.id.localeCompare(b.id),
      );
  return revisePlan(
    {
      ...assessment,
      problems,
      unselectedProblems: selected
        ? [...optional, problem]
        : optional.filter((item) => item.id !== problem.id),
    },
    assessment.weights,
  );
}
