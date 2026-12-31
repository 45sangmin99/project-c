import type { PracticeManifest } from '@/lib/practice-catalog';

interface GuideContent {
  readonly role: string;
  readonly series: string;
  readonly stage: string;
  readonly overview: string;
  readonly criteria: readonly (readonly [string, string])[];
}

export interface GuideInfo extends GuideContent {
  readonly title: string;
  readonly company: string;
  readonly logo: string;
  readonly minutes: number | null;
  readonly instructions: readonly (readonly [string, string])[];
  readonly submission: string;
}

export interface Exam {
  date: string;
  dateLabel?: string;
  duration?: string;
  deadline?: string;
  submission: string;
  tools: string;
  logo?: string;
  guide?: GuideContent;
  assignment?: Exam['posting'];
  posting: {
    title: string;
    url?: string;
    details: readonly [
      readonly [string, string],
      ...Array<readonly [string, string]>,
    ];
  };
  reviews: readonly {
    author: string;
    date: string;
    title: string;
    url: string;
  }[];
}

const reviews: Exam['reviews'] = [
  {
    author: 'smj_716',
    date: '2026.03.10',
    title: '무신사 AI ROOKIE ENGINEERING 합격 회고',
    url: 'https://velog.io/@smj_716/무신사-AI-ROOKIE-ENGINEERING-합격-회고',
  },
  {
    author: 'NHJ.log',
    date: '2026.03.08',
    title:
      '무신사 AI Native Engineer 3차 면접 회고: 단일 Record 경합과 Hot Spot 문제',
    url: 'https://hyeongjin.me/posts/musinsa-rookie-3/',
  },
  {
    author: '김민석',
    date: '2026.03.04',
    title: '무신사 AI Native Engineer 최종 합격 회고',
    url: 'https://velog.io/@alstjrzla/무신사-AI-Native-Engineer-합격-회고',
  },
  {
    author: '박용준',
    date: '2026.02.22',
    title: '무신사 2차 코딩테스트 후기 및 개선',
    url: 'https://github.com/0xmiles/0xmiles.github.io/blob/5f68c8dd2e2f2513fbf7c8b8fa6a79165eca921e/src/content/posts/%EB%AC%B4%EC%8B%A0%EC%B0%A8_2%EC%B0%A8_%EC%BD%94%EB%94%A9%ED%85%8C%EC%8A%A4%ED%8A%B8_%ED%9B%84%EA%B8%B0_%EB%B0%8F_%EA%B0%9C%EC%84%A0.md',
  },
  {
    author: '이광해',
    date: '2026.02.20',
    title: '무신사 AI Rookies 1, 2차 코딩 테스트 회고(합격)',
    url: 'https://velog.io/@yds05074/무신사-1-2차-AI-코딩-테스트-회고합격',
  },
  {
    author: 'S05p',
    date: '2026.02.21',
    title: '무신사 과제 회고',
    url: 'https://s05p.github.io/page/2/',
  },
  {
    author: '황토소금',
    date: '2026.02.18',
    title:
      '2026 무신사 MUSINSA ROOKIE AI NATIVE ENGINEER(인턴) 1차, 2차 코딩 테스트 후기',
    url: 'https://velog.io/@bcgo99/2026-무신사-MUSINSA-ROOKIE-AI-NATIVE-ENGINEER인턴-1차-2차-코딩-테스트-후기',
  },
  {
    author: '뚜루미',
    date: '2026.02.16',
    title: '무신사 AI Native Engineer 2차 코딩테스트 회고',
    url: 'https://velog.io/@durumi99/무신사-AI-Native-Engineer-2차-코딩테스트-회고',
  },
  {
    author: 'NHJ.log',
    date: '2026.02.14',
    title: '무신사 AI Native Engineer 2차 코딩테스트 회고',
    url: 'https://hyeongjin.me/posts/musinsa-rookie-2/',
  },
  {
    author: 'Juferis',
    date: '2026.02.08',
    title: '무신사 AI 네이티브 개발자(Rookie) 2차 코딩 테스트 후기',
    url: 'https://medium.com/@juferis13/musinsa-ai-native-coding-test-review-cfcc393cf3f4',
  },
];

export const practiceExams = new Map<string, Exam>([
  [
    'musinsa',
    {
      date: '2026.02.08',
      submission: 'GitHub 비공개 저장소',
      tools: 'AI 도구 자유 선택',
      logo: '/companies/musinsa.png',
      guide: {
        role: 'AI Native Engineer',
        series: '루키 1기',
        stage: '2차 AI 코딩 테스트',
        overview:
          '대학 IT팀의 백엔드 개발자로 수강신청 API를 구현합니다. 남은 자리가 하나인 강좌에 100명이 동시에 신청해도 한 명만 등록돼야 합니다.',
        criteria: [
          [
            '서버 구동과 기본 API',
            '1분 안에 초기 데이터를 만들고 GET /health에 HTTP 200으로 응답해야 합니다. 학생·교수·강좌 조회, 수강신청과 취소, 시간표 조회를 확인합니다.',
          ],
          [
            '학사 규칙과 동시성',
            '정원과 학기당 18학점 제한, 시간표 충돌을 검증합니다. 남은 한 자리에 100명이 동시에 신청해도 한 명만 등록돼야 합니다.',
          ],
          [
            'AI 활용과 설계 근거',
            '프롬프트와 에이전트 지침, 설계 결정의 이유, 테스트 범위와 Git 커밋 이력을 확인합니다.',
          ],
        ],
      },
      posting: {
        title: '무신사 루키 1기 · AI Native Engineer',
        url: 'https://www.saramin.co.kr/zf_user/jobs/view?rec_idx=52862820',
        details: [
          ['채용 형태', '6개월 채용전환형 인턴'],
          ['접수 기간', '2026.01.16 – 01.25 · 마감'],
          [
            '주요 업무',
            'AI 개발 도구를 활용한 무신사 서비스 개발, 현업 개발자와 페어 프로그래밍 및 코드 리뷰, 기획자·디자이너와 협업',
          ],
          [
            '지원 자격',
            '2026년 2월까지 졸업 예정 또는 기졸업, 병역필 또는 면제. 프로그래밍 언어 1개 이상에 익숙하고 AI 에이전트로 개발한 경험이 있거나 관련 기술을 익혀 적용할 수 있는 사람',
          ],
          [
            '우대 사항',
            '프론트엔드·백엔드 개발, AI를 활용한 제품 개발, Git 협업 경험. 테스트와 품질 개선에 대한 관심, 기술 블로그·GitHub 학습 기록',
          ],
          ['기출 전형', '2차 AI 코딩 테스트 · GitHub 비공개 저장소로 제출'],
        ],
      },
      assignment: {
        title: '2차 AI 코딩 테스트 · 수강신청 서버',
        details: [
          [
            '시험 전',
            '빈 비공개 저장소를 새로 만들고 musinsa-rookie를 초대합니다. 저장소 주소는 Google Forms로 제출합니다.',
          ],
          [
            '시험 중',
            '시작과 함께 PROBLEM.md가 공개됩니다. GitHub Discussions에서 명세와 제출 절차를 질문할 수 있습니다. 응시자 간 협업은 금지되며 종료 후 커밋은 평가에서 제외됩니다.',
          ],
          [
            '실행 검증',
            '1분 이내에 초기 데이터를 만들고 GET /health에 200으로 응답해야 합니다. 잔여 한 자리에는 동시 신청 100건 중 한 건만 성공해야 합니다.',
          ],
          [
            '제출 기록',
            '소스와 빌드 설정, README.md, 에이전트 지침, 요구사항 분석과 API 문서, prompts/의 프롬프트 이력을 함께 제출합니다.',
          ],
          [
            '평가 순서',
            '서버 구동과 기본 API → 정원·학점·시간 충돌과 동시성 → AI 활용 기록, 설계 근거, 테스트와 Git 이력 순입니다.',
          ],
        ],
      },
      reviews,
    },
  ],

  [
    'officeagent-documents',
    {
      dateLabel: '공고일',
      date: '2026.07.28',
      duration: '본인 첫 커밋부터 168시간',
      deadline: '2026.08.09 23:59 KST',
      tools: 'Claude Code SDK 또는 Codex CLI',
      submission: 'GitHub 비공개 저장소에 최종 커밋 푸시',
      posting: {
        title: 'OfficeAgent · 정규직 백엔드 엔지니어 1명',
        url: 'https://github.com/roboco-io/officeagent-onboarding-challenge/blob/fc7f9b2303b5a940ac39e39df4c6c690415bc7c1/docs/PRD.md',
        details: [
          [
            '담당 과제',
            '문서에서 근거를 찾아 답변과 출처를 실시간으로 전송하는 질의응답 API 개발',
          ],
          ['개발 환경', 'Python 3.11 이상 · FastAPI · 구독 기반 LLM 연동'],
          [
            '시작 절차',
            '비공개 저장소를 만들고 첫 커밋 전에 serithemage를 협업자로 초대합니다. 템플릿 생성 커밋은 작업 시간에서 제외합니다.',
          ],
          [
            '작업 기록',
            'Retrobot을 활성화하고 작업한 날마다 한 번 이상 푸시합니다. 168시간과 최종 마감 중 먼저 도래하는 시점까지 평가합니다.',
          ],
        ],
      },
      assignment: {
        title: '문서 질의응답 API · 실행 검증',
        details: [
          [
            '자동 테스트',
            '파일에서 추출한 텍스트가 저장되는지, 기대한 문서가 검색 상위에 나오는지, 문서를 바꾸면 관련 캐시가 사라지는지 검증합니다.',
          ],
          [
            '불합격 사유',
            '안내대로 실행할 수 없거나 응답을 고정한 경우, 벡터 검색이나 캐시 DB가 없는 경우, 자동화 테스트가 전혀 없는 경우 등이 해당합니다.',
          ],
          [
            '제출물',
            '구현 코드, README.md, ARCHITECTURE.md, PROMPT_DESIGN.md, tests/, retros/',
          ],
          [
            '평가 배점',
            'RAG 23점 · 백엔드 설계 18점 · LLM 활용 18점 · 캐싱 18점 · 프롬프트 13점 · 테스트 10점. AI 협업 과정은 별도 20점.',
          ],
        ],
      },
      reviews: [],
    },
  ],
  [
    'officeagent-migration',
    {
      dateLabel: '지문 버전',
      date: '2026.05.21',
      deadline: '2026.05.31 23:59 KST',
      tools: 'Claude Code 권장 · Codex CLI와 Gemini CLI도 허용',
      submission: 'GitHub 비공개 저장소 · 예외 시 ZIP',
      posting: {
        title: 'OfficeAgent · 주니어 DevOps/AIOps 정규직',
        url: 'https://github.com/roboco-io/officeagent-devops-onboarding-challenge/blob/acdbca6af5d44451fd7c0820afc04b5771a31445/docs/PRD.md',
        details: [
          [
            '첫 프로젝트',
            'AWS에서 운영 중인 OfficeAgent를 NHN 클라우드와 오픈스택 기반 고객 환경으로 이전하는 방안 설계',
          ],
        ],
      },
      assignment: {
        title: '클라우드 이전 설계 · 발표 전형',
        details: [
          [
            '분석 범위',
            '네트워크·보안, 데이터·저장소, 컴퓨트·배포, 운영·관측, 비용·규제 중 최소 두 영역을 깊이 분석합니다. 나머지는 서비스 대응 관계와 미해결 가정을 정리합니다.',
          ],
          [
            '조사 근거',
            'NHN Cloud와 OpenStack 공식 문서, CSAP 가이드 등 판단에 사용한 1차 자료의 주소나 화면을 남깁니다.',
          ],
          [
            '검증 방법',
            '검증을 통과한 인프라 코드 골격, 이전 리허설 체크리스트, 데이터 무결성 쿼리, 운영 절차서 중 하나 이상을 제출합니다. 실제 배포는 필요 없습니다.',
          ],
          [
            '제출물',
            '이전 계획서, 아키텍처 설계서, 검증 자료, 발표 자료, 회고 기록',
          ],
          ['발표', '마감 후 7일 이내 · 화상 발표 30분과 질의응답 30분'],
        ],
      },
      reviews: [],
    },
  ],
  [
    'toss-scheduling',
    {
      posting: {
        title: '토스 · 프로덕트 디자이너 챌린지 2026',
        details: [
          [
            '지원 방식',
            '경력 제한 없이 포트폴리오 대신 과제 결과물과 세 문항의 답변으로 지원합니다.',
          ],
          [
            '일정',
            '6월 26일 접수 시작 → 7월 12일 23시 59분 마감 → 7월 20일 결과 발표 및 인터뷰 일정 안내',
          ],
          [
            '이후 전형',
            '직무 인터뷰 → 문화 적합성 인터뷰 → 레퍼런스 체크 → 처우 협의 → 최종 합격 및 입사',
          ],
        ],
      },
      assignment: {
        title: '디자인 과제 · 6명의 회의 일정 조율',
        details: [
          [
            '과제',
            '같은 회사의 동료 6명이 다음 주까지 한 시간 동안 회의할 수 있도록 일정을 조율하는 경험을 설계합니다.',
          ],
          [
            '사용자 조건',
            '필수 참석자와 선택 참석자가 섞여 있고, 외근이 잦거나 점심 직후를 피하고 싶은 동료가 있습니다.',
          ],
          [
            '작업 범위',
            '기기와 플랫폼은 자유입니다. 사용자가 일정을 확정하는 핵심 흐름을 보여줍니다.',
          ],
          [
            '제출물',
            '발견한 문제와 그 이유, 해결 방식과 설계 근거에 대한 세 답변을 작성하고 프로토타입·웹사이트·영상 등 결과물 링크를 첨부합니다.',
          ],
          ['평가 항목', '문제 정의, 솔루션 설계, 시각적 완성도'],
        ],
      },
      dateLabel: '접수 기간',
      date: '2026.06.26 – 07.12',
      deadline: '2026.07.12 23:59 KST',
      tools: '리서치부터 UI 디자인까지 AI 사용 가능',
      submission: '질문 3개 답변과 결과물 URL · Google Drive 제외',
      reviews: [
        {
          title:
            '후보자의 시선으로 바라본, 토스 Product Designer Challenge 2026',
          author: '토스 · 합격자 인터뷰',
          date: '2026.12.10',
          url: 'https://toss.im/career/article/55741',
        },
      ],
    },
  ],
  [
    'wishket-unicommerce',
    {
      posting: {
        title: '위시켓 AIDP · Internal Research Engineer',
        details: [
          [
            '담당 업무',
            '고객사에 파견된 엔지니어가 구축한 시스템을 인수해 안정적으로 운영하고, 반복 업무를 에이전트에 넘길 범위를 설계합니다.',
          ],
          [
            '관련 공고',
            '개발·데이터 엔지니어링·BI 구축 경험을 요구합니다. 개발 도구를 직접 활용하고 투자 대비 효과와 총소유비용을 고려해 개선안을 정합니다.',
          ],
          [
            '전형 단계',
            'IRE 면접 대상자가 사전에 작성하는 과제입니다. 인수한 ERP의 변화를 어떻게 감지하고 대응할지 설명합니다.',
          ],
        ],
      },
      assignment: {
        title: '사전 과제 · UniCommerce 운영 자동화',
        details: [
          [
            '판단 기준',
            '자동화 비용과 위험을 비교해 우선순위를 정합니다. 승인 절차를 전부 없애거나 매번 사람의 개입이 필요한 설계는 감점 요인입니다.',
          ],
          [
            '과제',
            '쇼핑몰과 ERP를 인수한 AI 에이전트가 운영 업무를 수행하도록 시스템 프롬프트를 작성합니다.',
          ],
          [
            '업무 범위',
            '고객 문의와 클레임 대응, 발주 및 송장 처리, 이벤트 페이지 작성, 유지보수와 기능 개선 제안',
          ],
          [
            '판단 기준',
            '재고 경보·배치 실패·이상 주문 등 상황에 따라 자동 처리할 일과 담당자에게 보고할 일을 구분합니다.',
          ],
          [
            '제출물',
            '완성된 시스템 프롬프트가 필수입니다. 자동화 범위와 예외 처리 기준을 정한 이유도 함께 제출하도록 권장합니다.',
          ],
        ],
      },
      dateLabel: '지문 버전',
      date: '2026.08.04',
      tools: '작성 도구 지정 없음',
      submission: '시스템 프롬프트 원문 · 설계 근거 문서 권장',
      reviews: [],
    },
  ],
  [
    'opensurvey-list',
    {
      posting: {
        title: '오픈서베이 · 백엔드 엔지니어 채용',
        details: [
          [
            '모집 직무',
            '신입 · 경력 1~3년. 합성패널 분석 API와 데이터 처리 파이프라인, AI 에이전트 실행 환경을 개발합니다.',
          ],
          [
            '지원 자격',
            '신입은 Java 또는 Kotlin으로 백엔드 기능을 완성한 경험, 경력은 Spring Boot 기반 서비스의 개발·운영 경험을 요구합니다.',
          ],
          [
            '전형 순서',
            '서류 심사 → 사전과제 → 1차 인터뷰 → 2차 인터뷰 → 최종 합격',
          ],
          [
            '공고 기준',
            '사전과제는 안내 후 7일 안에 제출하며 예상 작업 시간은 약 4시간입니다. 두 공고 모두 과제명은 명시하지 않았습니다.',
          ],
          [
            '인터뷰',
            '1차에서는 직접 구현한 부분과 기술 선택 이유를, 2차에서는 협업과 문제를 끝까지 해결한 경험을 묻습니다.',
          ],
        ],
      },
      assignment: {
        title: '공개 과제 · 오베이 설문 목록 API',
        details: [
          [
            '구현 목표',
            '오베이 설문과 제휴 설문을 GET /surveys로 한 번에 조회합니다. 제목 검색, 참여 상태 필터, 수정일·보상·소요 시간 정렬과 페이지별 조회를 지원합니다.',
          ],
          [
            '데이터 조건',
            '두 원본은 전체 목록만 제공하고 변경 알림이 없습니다. 오베이는 바로 응답하지만 제휴사는 응답이 늦거나 실패하거나 아예 응답하지 않을 수 있습니다.',
          ],
          [
            '제공 자료',
            '오베이 3건과 제휴사 3건이 각각 ID 1~3을 사용합니다. 설문은 source와 id를 함께 사용해 구분합니다.',
          ],
          [
            '실행 환경',
            'Java와 Kotlin 템플릿 모두 Spring Boot 4.1.2와 JDK 25를 사용합니다. ./gradlew bootRun으로 실행하면 8080 포트에서 동작해야 합니다.',
          ],
          [
            '결정 기록',
            'solution.md에 요청·응답 예시, 채택한 구조와 버린 대안, 검증 방법과 한계, 선택을 바꿀 조건, AI나 다른 자료에서 받아들이지 않은 제안 한 가지와 이유를 40행 이내로 기록합니다.',
          ],
        ],
      },
      dateLabel: '지문 버전',
      date: '2026.11.13',
      tools: 'Java 또는 Kotlin · AI 사용 조건 미기재',
      submission: '저장소에 구현 코드, 테스트, solution.md 등록',
      reviews: [],
    },
  ],
  [
    'artinus-ocr',
    {
      posting: {
        title: 'ARTINUS · 프런트엔드 엔지니어 과제 전형',
        details: [
          [
            '모바일 개발',
            'iOS와 Android에서 동일한 촬영·인식 기능이 동작해야 합니다. 화면 디자인은 평가에서 제외됩니다.',
          ],
          [
            'AI 활용',
            'AI에 맡긴 작업과 프롬프트, 생성 결과를 검증하고 개선한 과정을 평가합니다. 기각한 제안이 있다면 README에 남깁니다.',
          ],
        ],
      },
      assignment: {
        title: '모바일 과제 · 촬영 이미지의 문자 인식',
        details: [
          [
            '실기기 검증',
            '문자 인식 중에도 화면이 멈추지 않아야 합니다. 메모리와 발열, 어둡거나 흐리거나 기울어진 사진 처리도 확인합니다.',
          ],
          [
            '과제',
            '카메라로 사진을 찍고 이미지에서 인식한 글자를 화면에 표시하는 모바일 앱을 구현합니다.',
          ],
          [
            '개발 환경',
            'React Native 또는 Flutter. OCR 엔진과 라이브러리는 자유이며 기기 내 처리와 서버 처리 모두 허용됩니다.',
          ],
          [
            '평가 항목',
            '실제 기기의 미리보기 성능, 권한 거부와 인식 실패 처리, 테스트 방법, AI 결과물의 검증과 개선',
          ],
          [
            '제출물',
            'iOS와 Android에서 빌드 가능한 코드와 README를 제출합니다. 선택한 기술의 이유, AI에 맡긴 범위, 직접 수정하거나 검증한 부분을 기록합니다.',
          ],
        ],
      },
      date: '2026.09',
      tools: 'Claude Code, Codex 등 AI 코딩 도구',
      submission: 'GitHub 저장소 URL을 이메일로 제출',
      reviews: [],
    },
  ],
  [
    'postmath-meetup',
    {
      posting: {
        title: 'Post-Math · 백엔드 개발자 채용 과제',
        details: [
          [
            '평가 방식',
            '명세 v2026.1 기준으로 요구사항의 빈칸을 발견하고 대안을 비교하는 과정까지 평가합니다. Go 경험은 필수가 아닙니다.',
          ],
          [
            '진행 방식',
            '초기 커밋 이후에는 feat/* 브랜치에서 PR을 거쳐 main에 반영합니다. 면접관을 PR에 멘션하면 영업일 기준 24시간 내 답변합니다.',
          ],
          [
            '제출 후',
            '안내 메일에 따라 약 30분간 리뷰 인터뷰를 진행하거나 2,000자 안팎의 회고 리포트를 작성합니다.',
          ],
        ],
      },
      assignment: {
        title: '구현 과제 · 모임 신청과 승인',
        details: [
          [
            '과제',
            '호스트가 모임을 만들고 참가 신청을 승인하거나 거절할 수 있는 API를 개발합니다.',
          ],
          [
            '개발 환경',
            'Go 1.26 · Gin · GORM · PostgreSQL 18. Docker Compose로 API와 DB가 함께 실행되어야 합니다.',
          ],
          [
            '주요 조건',
            '여러 사용자의 동시 신청을 처리하고, 모임 목록의 조회 건수가 늘어도 SQL 쿼리 수가 늘어나지 않도록 구현합니다.',
          ],
          [
            '설계 기록',
            '명세에서 빠진 정책은 PR에서 질문하거나 직접 결정합니다. 대안과 판단 근거를 DECISIONS.md에 남깁니다.',
          ],
          [
            '제출 방식',
            '비공개 저장소 URL을 전달합니다. 지정 마감 또는 자율 제출 중 안내 메일에 적힌 방식을 따르며 채용 종료 후에도 비공개로 유지합니다.',
          ],
        ],
      },
      dateLabel: '지문 개정',
      date: '2026.08',
      deadline: '안내 메일 기준 · 자율 제출은 10일 안팎 권장',
      tools: 'AI 도구 제한 없음',
      submission: '비공개 저장소 URL · 실행 검증은 main 기준',
      reviews: [],
    },
  ],
  [
    'babybilly-service',
    {
      posting: {
        title: '빌리지베이비 · 베이비빌리 백엔드 관련 공고',
        details: [
          [
            '담당 업무',
            '서비스 요구사항을 데이터 모델과 REST API로 설계합니다. 기획·디자인·클라이언트 개발팀과 협업하고 기술 결정과 개발 지식을 문서화합니다.',
          ],
          [
            '지원 요건',
            '실사용자가 있는 서비스의 개발·운영 경험, NestJS 등 서버 프레임워크 활용 경험, 관계형 데이터베이스와 SQL 활용 능력을 요구합니다.',
          ],
        ],
      },
      assignment: {
        title: '공개 과제 · 베이비빌리 신규 기능',
        details: [
          [
            '담당 업무',
            '임신·육아 가정을 위한 앱을 개발하고 운영합니다. 임신 주차별 정보, 부모 커뮤니티 ‘베동’, 육아용품 쇼핑, 푸시 알림을 제공하는 서비스입니다.',
          ],
          [
            '과제',
            '앱에 추가할 기능 한 가지를 직접 기획하고 백엔드 API와 DB 스키마를 구현합니다.',
          ],
          [
            '필수 조건',
            '동시 요청, 데이터 정합성, 비동기 큐 처리, 외부 서비스 장애 중 하나 이상을 선택해 실제로 문제를 막는 로직을 구현합니다.',
          ],
          [
            '개발 환경',
            'Node.js · TypeScript · MySQL 8.0 · Redis 7 · RabbitMQ 3. NestJS를 권장합니다. 여러 서버가 동시에 요청을 받는 상황을 가정하며 실제 EKS 배포는 필요 없습니다.',
          ],
          [
            'AI 활용 기록',
            'AI_REPORT.md에 핵심 프롬프트, AI 코드의 한계와 직접 고친 사례, 관련 커밋 해시 7자리를 기록합니다. 웹 AI를 썼다면 대화 공유 링크도 포함합니다.',
          ],
          [
            '제출물',
            '비공개 저장소에 실행 가능한 코드와 AI_REPORT.md를 올립니다. README.md에는 기획 의도, ERD, 선택한 기술과 포기한 대안, 실행·테스트 방법을 담습니다.',
          ],
          [
            '2차 기술 면접',
            '제출한 프롬프트와 커밋 순서를 바탕으로 구현 과정과 판단 근거를 질문합니다.',
          ],
        ],
      },
      dateLabel: '지문 버전',
      date: '2026.11.24',
      tools: 'Claude, ChatGPT, Cursor, Copilot 등 자유 선택',
      submission: '비공개 GitHub 저장소에 면접관 초대 후 URL 회신',
      reviews: [],
    },
  ],
  [
    'supalead-tracking',
    {
      posting: {
        title: '수파리드 · Data·Product Engineer 관련 공고',
        details: [
          [
            '담당 업무',
            '웹과 앱에서 체류 시간, 스크롤 등 행동 데이터를 수집하고 광고 유입부터 상담·계약·매출까지 연결합니다.',
          ],
          [
            '데이터 처리',
            '실시간 처리와 배치 처리를 설계하고 ClickHouse에서 대량의 이벤트를 분석합니다. 중복 처리와 데이터 유실을 관리합니다.',
          ],
        ],
      },
      assignment: {
        title: '설계 과제 · 광고별 성과 추적',
        details: [
          [
            '제출 절차',
            'GitHub 템플릿으로 개인 비공개 저장소를 만들고 작업을 마친 뒤 doubleDrake를 초대합니다. 다이어그램은 텍스트, Mermaid, draw.io 등으로 첨부합니다.',
          ],
          [
            '과제',
            '고객 웹사이트의 행동 데이터를 수집하고 광고 성과를 집계하는 서비스의 설계 문서를 작성합니다.',
          ],
          [
            '선택 주제',
            '데이터 파이프라인, 데이터 정합성, SDK 설계, 장애 대응과 운영, 시스템 이전 중 관심 있는 과제를 선택합니다.',
          ],
          [
            '제출물',
            '다른 엔지니어가 구현을 시작할 수 있을 만큼 구체적인 Markdown 문서입니다. 구현 코드는 요구하지 않습니다.',
          ],
          [
            '평가 항목',
            '정보가 부족한 곳에서 세운 가정과 설계 판단의 근거를 봅니다.',
          ],
        ],
      },
      dateLabel: '지문 버전',
      date: '2026.04.18',
      duration: '과제 수락 후 24시간',
      tools: 'AI 도구 자유 선택',
      submission: '비공개 GitHub 저장소에 Markdown 설계 문서 제출',
      reviews: [],
    },
  ],
  [
    'allra-basket',
    {
      posting: {
        title: '올라핀테크 · 개발 직군 채용 절차',
        details: [
          [
            '전형 순서',
            '서류 → 과제 → 비대면 기술 인터뷰 → 대면 컬처 인터뷰 → 최종 합격',
          ],
          [
            '과제 면접',
            '제출한 과제를 바탕으로 질문합니다. 면접 때 작성 내용이 별도로 제공되지 않아 필요한 내용은 직접 기록해 둬야 합니다.',
          ],
          ['마감 정책', '회사 채용 안내에 따르면 과제 기한 연장은 어렵습니다.'],
        ],
      },
      assignment: {
        title: '백엔드 과제 · 올라 마켓',
        details: [
          [
            '주문 처리',
            '장바구니 전체 금액을 합산하고 재고를 관리합니다. 결제 성공·실패에 따라 응답을 구분하고 생성, 결제 대기, 완료, 취소 등 주문 상태를 관리합니다.',
          ],
          [
            '과제',
            '상품 검색부터 사용자별 장바구니, 주문과 결제까지 처리하는 온라인 마켓 서버를 구현합니다.',
          ],
          [
            '개발 환경',
            'Java 17 이상 · Spring Boot 3.x 이상 · MySQL 8.0 이상 · JPA 또는 QueryDSL',
          ],
          [
            '필수 기능',
            '상품 검색과 페이지 처리, 장바구니 품절 표시, 재고 부족 처리, 모의 결제 API 연동과 결제 이력 관리',
          ],
          [
            'AI 활용 기록',
            'AI를 썼다면 해결하려던 문제와 사용 범위, 주요 프롬프트와 응답을 PR에 남깁니다.',
          ],
          [
            '제출 방식',
            '비공개 저장소 이름은 allra-backend-assignment입니다. README.md 상단에 이름을 쓰고 담당자를 협업자로 초대합니다.',
          ],
        ],
      },
      dateLabel: '지문 버전',
      date: '2025.08.25',
      tools: 'AI 도구 허용 · 사용 내역 기록 필수',
      submission: 'GitHub 비공개 저장소에 담당자 초대',
      reviews: [],
    },
  ],
]);

/** 과제별로 안내가 준비된 경우에만 공통 응시 단계를 표시한다. */
export function getPracticeGuide(
  id: string,
  practice: PracticeManifest,
): GuideInfo | undefined {
  const exam = practiceExams.get(id);
  if (!exam?.guide || !exam.logo || !exam.assignment) return undefined;
  const details = exam.assignment.details;
  return {
    ...exam.guide,
    company: practice.client,
    logo: exam.logo,
    title: practice.title,
    minutes: practice.timeLimitMinutes ?? null,
    instructions: details.filter(
      ([name]) => name === '시험 전' || name === '시험 중',
    ),
    submission:
      details.find(([name]) => name === '제출 기록')?.[1] ?? exam.submission,
  };
}
