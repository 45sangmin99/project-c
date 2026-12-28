// 전형 내용은 2026.12.25~28 수집한 공고 본문, 마감일은 12.28 원문 기준.
export interface HiringPost {
  company: string;
  title: string;
  role: string;
  stage: string;
  detail: string;
  url: string;
  start?: string;
  deadline?: string;
  color: string;
  brand: string;
  banner?: {
    title: string;
    subtitle: string;
    label: string;
    schedule: string;
    poster: string;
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
  },
  company: '무신사',
  brand: 'MUSINSA',
  color: '#272525',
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
    },
    company: '스러운스튜디오',
    brand: '스러운',
    color: '#ffb5cf',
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
    },
    company: '업스테이지',
    brand: 'Upstage',
    color: '#bdb4ff',
    title: 'Full-stack Product Manager',
    role: '기획',
    stage: '코딩 테스트',
    detail:
      '컬처 인터뷰에서 AI에 자연어로 지시해 코드를 만드는 바이브 코딩 테스트를 봐요.',
    url: 'https://www.wanted.co.kr/wd/360953',
  },
  {
    company: '컬리',
    brand: 'Kurly',
    color: '#56217b',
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
    color: '#a9e8ca',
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
    color: '#99ceff',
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
    color: '#f2cebe',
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
    color: '#ffd880',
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
    color: '#ffc29b',
    title: 'AI 콘텐츠 운영·자동화 인턴',
    role: '콘텐츠',
    stage: '영상 제작',
    detail: 'AI 도구를 활용해 숏폼 영상 한 편을 기획부터 제작까지 완성해요.',
    url: 'https://www.wanted.co.kr/wd/403569',
  },
  {
    company: '비큐에이아이',
    brand: '비큐에이아이',
    color: '#aacef1',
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
    color: '#a9e8ca',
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
    color: '#f9b5ad',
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
    color: '#272525',
    title: '2026 무신사 루키 · 신입 개발자',
    role: '개발',
    stage: '코딩 테스트',
    detail:
      '2차 시험에서 AI 에이전트와 함께 대학 수강신청 서버를 구현하고 설계 근거를 기록해요.',
    url: 'https://www.superookie.com/jobs/696dc9af18a44a3b8728c15a',
    deadline: '2026-01-25',
  },
];
