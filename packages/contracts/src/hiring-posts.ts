// 전형 내용은 2026.12.25~29 확인한 공고 본문과 마감 안내 기준.
export interface HiringPost {
  company: string;
  title: string;
  role: string;
  stage: string;
  detail: string;
  url: string;
  start?: string;
  deadline?: string;
  logo: string;
  homeLogo?: string;
  color: string;
  brand: string;
  banner?: {
    title: string;
    subtitle: string;
    label: string;
    schedule: string;
    poster: string;
    practiceId: string;
    theme: 'musinsa' | 'srun' | 'upstage';
  };
}

export const MUKIES: HiringPost = {
  banner: {
    title: '2027 무신사 루키 2기',
    subtitle: 'Product Engineer',
    label: '채용전환형 인턴 · 1차 & 2차 AI Test',
    schedule: '서류 접수　1.4(월) 14:00 ~ 1.15(금) 17:00',
    poster: 'ROOKIE',
    theme: 'musinsa',
    practiceId: 'musinsa',
  },
  company: '무신사',
  brand: 'MUSINSA',
  logo: '/companies/musinsa.png',
  color: '#000000',
  title: '2027 무신사 루키 2기 · Product Engineer',
  role: '개발',
  stage: '1·2차 AI Test',
  detail:
    'AI 에이전트로 실제 제품 문제를 해결해요. 결과물과 함께 문제를 정의하고 검증하는 과정도 평가해요.',
  url: 'https://mukie.musinsa.jobs/s2/position',
  deadline: '2027-01-15',
  start: '2027-01-04',
};

export const POSTS: HiringPost[] = [
  MUKIES,
  {
    banner: {
      title: '스러운스튜디오',
      subtitle: '웹 콘텐츠 디자이너',
      label: '디자인 과제 · AI 활용 방식 평가',
      schedule: '웹 퍼블리싱 직무　2027.2.16 마감',
      poster: 'DESIGN',
      theme: 'srun',
      practiceId: 'toss-scheduling',
    },
    company: '스러운스튜디오',
    brand: '스러운',
    logo: '/companies/srun-studio.png',
    color: '#15a900',
    title: '웹 퍼블리싱 콘텐츠 디자이너',
    role: '디자인',
    stage: '디자인 과제',
    detail:
      '디자인을 구현할 때 AI를 어떻게 쓰고 어떤 작업부터 처리했는지 평가해요.',
    url: 'https://www.wanted.co.kr/wd/398498',
    deadline: '2027-02-16',
  },
  {
    banner: {
      title: '업스테이지',
      subtitle: 'Product Manager',
      label: '컬처 인터뷰 · 바이브 코딩 테스트',
      schedule: 'Full-stack Product Manager　상시채용',
      poster: 'STUDIO',
      theme: 'upstage',
      practiceId: 'wishket-unicommerce',
    },
    company: '업스테이지',
    brand: 'Upstage',
    logo: '/companies/upstage.png',
    color: '#805cfb',
    title: 'Full-stack Product Manager',
    role: '기획',
    stage: '코딩 테스트',
    detail:
      '컬처 인터뷰에서 AI에 자연어로 지시해 코드를 만드는 바이브 코딩 테스트를 봐요.',
    url: 'https://www.wanted.co.kr/wd/360953',
  },
  {
    company: '페이플',
    brand: 'Payple',
    logo: '/companies/payple.png',
    color: '#f7f6fc',
    title: 'AI Product Builder · 핀테크 결제',
    role: '개발',
    stage: '실무 과제',
    detail:
      'AI로 기능을 구현하고 검증한 결과를 제출해요. 지원서에는 AI에 맡긴 일과 직접 판단한 일을 구분해 적어요.',
    url: 'https://career.rememberapp.co.kr/job/posting/360239',
  },
  {
    company: '맘스터치앤컴퍼니',
    brand: 'Mom’s Touch',
    logo: '/companies/momstouch.png',
    homeLogo: '/companies/momstouch-home.png',
    color: '#fff6ec',
    title: '콘텐츠 퍼포먼스 마케터',
    role: '마케팅',
    stage: '과제 시연',
    detail:
      '1차 면접에서 포트폴리오를 검토하고, 2차 면접에서 AI를 활용한 과제를 시연해요.',
    url: 'https://career.rememberapp.co.kr/job/posting/362680',
  },
  {
    company: '휴멜로',
    brand: 'Humelo',
    logo: '/companies/humelo.png',
    color: '#f3f7ff',
    title: 'Tikita AI 프로덕트 엔지니어 · 풀스택',
    role: '개발',
    stage: '기술 인터뷰',
    detail:
      '직접 출시한 제품을 소개하고 코딩 에이전트가 만든 코드에서 보안 문제를 어떻게 발견하고 예방했는지 설명해요.',
    url: 'https://career.rememberapp.co.kr/job/posting/338684',
  },
  {
    company: '에듀윌',
    brand: 'eduwill',
    logo: '/companies/eduwill.jpg',
    color: '#000000',
    title: 'CRM 마케터',
    role: '마케팅',
    stage: 'AI 활용 테스트',
    detail: '인성검사를 마친 뒤 1차 면접 전에 짧은 AI 활용 테스트를 봐요.',
    url: 'https://career.rememberapp.co.kr/job/posting/358926',
  },
  {
    company: '컬리',
    brand: 'Kurly',
    logo: '/companies/kurly.png',
    color: '#faf6fd',
    title: '커머스 백엔드 개발자',
    role: '개발',
    stage: '과제·코딩 테스트',
    detail:
      '직무 적합성 인터뷰와 함께 생성형 AI를 활용하는 사전 과제나 코딩 테스트를 진행해요.',
    url: 'https://career.rememberapp.co.kr/job/posting/270751',
  },
  {
    company: '제논',
    brand: 'GENON',
    logo: '/companies/genon.png',
    color: '#ffffff',
    title: 'AI Product Engineer',
    role: '개발',
    stage: '포트폴리오 면접',
    detail:
      'AI로 만든 작업물을 제출하고 1차 면접에서 본인 노트북으로 결과물을 소개해요.',
    url: 'https://career.rememberapp.co.kr/job/posting/309197',
  },
  {
    company: '에듀윌',
    brand: 'eduwill',
    logo: '/companies/eduwill.jpg',
    color: '#000000',
    title: '퍼포먼스 마케터',
    role: '마케팅',
    stage: 'AI 활용 테스트',
    detail:
      '1차 면접 전에 AI 활용 능력을 확인해요. 이후 별도 과제와 평판 조회가 이어져요.',
    url: 'https://career.rememberapp.co.kr/job/posting/358922',
  },
  {
    company: '매니패스트',
    brand: 'manyfast',
    logo: '/companies/manyfast.png',
    color: '#101214',
    title: '개발자',
    role: '개발',
    stage: '개발 환경 설명',
    detail:
      '코딩 에이전트의 작업 환경을 직접 구성한 이유와 AI가 작업을 마쳤다고 할 때 확인하는 방법을 설명해요.',
    url: 'https://www.wanted.co.kr/wd/367839',
  },
  {
    company: '컬리',
    brand: 'Kurly',
    logo: '/companies/kurly.png',
    color: '#faf6fd',
    title: '고객경험지원 담당자',
    role: '운영',
    stage: '사전 과제',
    detail: '생성형 AI로 사전 과제를 수행하고 직무 적합성 인터뷰를 진행해요.',
    url: 'https://career.rememberapp.co.kr/job/posting/334120',
  },
  {
    company: '에듀윌',
    brand: 'eduwill',
    logo: '/companies/eduwill.jpg',
    color: '#000000',
    title: '브랜드 팀장',
    role: '마케팅',
    stage: 'AI 활용 테스트',
    detail:
      '서류 전형과 인성검사 이후 1차 면접 단계에서 AI 활용 테스트를 봐요.',
    url: 'https://career.rememberapp.co.kr/job/posting/346896',
  },
  {
    company: '컬리',
    brand: 'Kurly',
    logo: '/companies/kurly.png',
    color: '#faf6fd',
    title: '레드팀 담당자',
    role: '개발',
    stage: '면접 실습',
    detail: '1차 직무 적합성 인터뷰에서 생성형 AI로 주어진 문제를 해결해요.',
    url: 'https://career.rememberapp.co.kr/job/posting/360791',
  },
  {
    company: '에듀윌',
    brand: 'eduwill',
    logo: '/companies/eduwill.jpg',
    color: '#000000',
    title: '마케팅 총괄 · 실장급 이상',
    role: '마케팅',
    stage: 'AI 활용 테스트',
    detail:
      '1차 면접 단계에 AI 활용 테스트가 포함돼요. 이후 과제와 평판 조회를 진행해요.',
    url: 'https://career.rememberapp.co.kr/job/posting/352349',
  },
  {
    company: '컬리',
    brand: 'Kurly',
    logo: '/companies/kurly.png',
    color: '#faf6fd',
    title: '물류센터 프로세스 개선 담당자',
    role: '운영',
    stage: '사전 과제',
    detail:
      '송파 물류센터의 업무 개선 직무로, 직무 적합성 면접 전에 생성형 AI로 과제를 풀어요.',
    url: 'https://www.wanted.co.kr/wd/341388',
  },
  {
    company: '윗유',
    brand: '윗유',
    logo: '/companies/witu.png',
    color: '#fff6f3',
    title: 'AX 엔지니어',
    role: '개발',
    stage: '코드 리뷰',
    detail:
      '기존 코드를 검토하고 개선해요. AI 도구를 썼다면 활용 방식도 평가에 반영돼요.',
    url: 'https://www.wanted.co.kr/wd/392673',
  },
  {
    company: '원티드랩',
    brand: 'wanted',
    logo: '/companies/wanted.png',
    color: '#f4f8ff',
    title: 'AX 비즈니스 컨설턴트',
    role: '영업',
    stage: '제안 발표',
    detail:
      '서류를 통과하면 AI로 자신을 소개하는 제안서를 만들고 직접 발표해요.',
    url: 'https://www.wanted.co.kr/wd/400733',
  },
  {
    company: '뷰티셀렉션',
    brand: 'Beauty Selection',
    logo: '/companies/beauty-selection.png',
    color: '#fff8f2',
    title: 'AI 디자이너 인턴',
    role: '디자인',
    stage: '포트폴리오 면접',
    detail:
      '포트폴리오를 만들 때 사용한 AI 도구와 프롬프트, 각각을 선택한 이유를 설명해요.',
    url: 'https://www.wanted.co.kr/wd/401333',
  },
  {
    company: '본투비',
    brand: '본투비',
    logo: '/companies/borntobe.png',
    color: '#f1fbf9',
    title: '그로스 PM · PO',
    role: '기획',
    stage: '현장 과제',
    detail:
      '면접 당일 회사 노트북에서 AI로 서비스 데이터를 분석하고 팀과 의견을 나눠요.',
    url: 'https://www.wanted.co.kr/wd/399561',
  },
  {
    company: '그루비엑스',
    brand: '그루비엑스',
    logo: '/companies/groovy-x.png',
    color: '#f6f7fa',
    title: 'AI 콘텐츠 운영·자동화 인턴',
    role: '콘텐츠',
    stage: '영상 제작',
    detail: 'AI 도구를 활용해 숏폼 영상 한 편을 기획부터 제작까지 완성해요.',
    url: 'https://www.wanted.co.kr/wd/403569',
  },
  {
    company: '비큐에이아이',
    brand: '비큐에이아이',
    logo: '/companies/bqai.png',
    color: '#ffffff',
    title: '사업 개발 (BD)',
    role: '영업',
    stage: '결과물 시연',
    detail:
      'AI로 직접 기획하고 완성한 업무 자동화 도구나 제안서, 분석 자료를 면접에서 보여줘요.',
    url: 'https://www.wanted.co.kr/wd/404996',
  },
  {
    company: '윗유',
    brand: '윗유',
    logo: '/companies/witu.png',
    color: '#fff6f3',
    title: 'AI 숏폼 콘텐츠 PD',
    role: '콘텐츠',
    stage: '영상 제작',
    detail:
      '제품과 참고 영상을 보고 숏폼 기획안과 AI 영상을 만들어요. 제작 의도와 프롬프트도 평가해요.',
    url: 'https://www.wanted.co.kr/wd/368936',
  },
  {
    company: '구다이글로벌',
    brand: 'Goodai Global',
    logo: '/companies/goodai-global.svg',
    color: '#f5f5f5',
    title: '2027 채용전환형 인턴 · 인사',
    role: '운영',
    stage: 'AI 활용 검사',
    detail:
      '조직 적합도 검사와 함께 2026년 12월 30일부터 2027년 1월 5일까지 AI 활용 검사를 진행해요.',
    url: 'https://goodaiglobal.ninehire.site/job_posting/TrNsWl5o',
    deadline: '2026-12-27',
  },
  {
    company: '무신사',
    brand: 'MUSINSA',
    logo: '/companies/musinsa.png',
    color: '#000000',
    title: '2026 무신사 루키 · 신입 개발자',
    role: '개발',
    stage: '코딩 테스트',
    detail:
      '2차 시험에서 AI 에이전트와 함께 대학 수강신청 서버를 구현하고 설계 근거를 기록해요.',
    url: 'https://www.superookie.com/jobs/696dc9af18a44a3b8728c15a',
    deadline: '2026-01-25',
  },
];
