// 가상 공채 지원서 전용. 각 항목의 시연용 등급으로 기재 내용과 서류 배점을 함께 구성한다.
const experiences = [
  {
    role: '백엔드',
    tools: ['Kotlin', 'Spring Boot', 'PostgreSQL'],
    team: '주문 플랫폼팀',
    work: '주문 내역 조회 API 개발과 결제 오류 로그 정리',
    project: '학내 공동 구매 서비스',
    contribution: '주문 생성과 결제 취소 API를 개발했습니다.',
    result:
      '재결제 때 주문이 두 번 생성되던 오류를 수정해 학기 말 공동 구매 320건을 처리했습니다.',
    motivation:
      '공동 구매를 운영하면서 결제는 끝났는데 주문 내역이 비어 있다는 문의를 받았습니다. 구매자가 결제 직후 자신의 주문 상태를 정확히 확인할 수 있는 서비스를 만들고 싶습니다.',
    goal: '주문부터 환불까지 상태가 바뀌는 과정을 익히고, 고객센터에서도 처리 경과를 바로 확인할 수 있는 조회 기능을 개발하고 싶습니다.',
    edge: '결제는 완료됐지만 응답이 끊긴 경우',
  },
  {
    role: '프론트엔드',
    tools: ['TypeScript', 'React', 'Playwright'],
    team: '상품 탐색팀',
    work: '상품 검색 화면 개발과 검색 필터 컴포넌트 관리',
    project: '독립 서점 재고 검색 웹',
    contribution: '지역과 도서명으로 재고를 찾는 검색 화면을 개발했습니다.',
    result:
      '검색어를 연달아 바꿀 때 이전 검색 결과가 다시 뜨던 문제를 해결해 서점 8곳에 배포했습니다.',
    motivation:
      '서점에서 원하는 책을 찾던 이용자가 조건을 하나 바꿀 때마다 목록 처음으로 돌아가는 모습을 봤습니다. 상품을 둘러보는 흐름이 끊기지 않는 화면을 만들고 싶습니다.',
    goal: '검색어와 필터를 함께 다루는 UI를 개선하고 싶습니다. 특히 뒤로 가기를 눌렀을 때 직전 목록을 그대로 복원하는 기능에 관심이 있습니다.',
    edge: '이전 검색의 응답이 마지막에 도착한 경우',
  },
  {
    role: '모바일',
    tools: ['Kotlin', 'Android', 'Room'],
    team: '모바일 앱팀',
    work: '장바구니 화면 개발과 로컬 저장 기능 유지보수',
    project: '동네 장보기 안드로이드 앱',
    contribution: '장보기 목록 편집과 기기 내 저장 기능을 맡았습니다.',
    result:
      '통신이 끊겨도 목록을 편집할 수 있도록 개선해 베타 사용자 65명에게 배포했습니다.',
    motivation:
      '통신이 잘 잡히지 않는 대형 마트에서 장보기 목록이 사라지는 경험을 계기로 앱 개발을 시작했습니다. 연결 상태가 바뀌어도 사용자가 하던 일을 이어갈 수 있는 앱을 만들고 싶습니다.',
    goal: '장바구니와 관심 상품을 여러 기기에서 일관되게 유지하는 기능을 개발하고 싶습니다.',
    edge: '목록을 저장하던 중 앱이 종료된 경우',
  },
  {
    role: '데이터 엔지니어링',
    tools: ['Python', 'SQL', 'Airflow'],
    team: '데이터 플랫폼팀',
    work: '일별 거래 데이터 적재와 정산 대시보드 운영',
    project: '학생 협동조합 매출 대시보드',
    contribution:
      '판매 내역을 정리하고 매장별 매출을 집계하는 배치 작업을 작성했습니다.',
    result:
      '뒤늦게 반영된 반품을 원래 주문일에 반영해 월말 집계 시간을 3시간에서 20분으로 줄였습니다.',
    motivation:
      '같은 달 매출을 두고 매장과 정산 담당자가 서로 다른 수치를 보고 있었습니다. 집계 기준과 데이터의 출처를 누구나 확인할 수 있는 환경을 만드는 일에 관심이 생겼습니다.',
    goal: '주문과 반품 데이터를 함께 다루는 파이프라인을 운영하고 누락된 데이터를 빠르게 찾는 모니터링 기능을 만들고 싶습니다.',
    edge: '월 마감 후 반품이 접수된 경우',
  },
  {
    role: '백엔드',
    tools: ['Java', 'Spring Boot', 'MySQL'],
    team: '커머스개발팀',
    work: '주문 내역 조회 API 개발과 쿠폰 발급 모듈 유지보수',
    project: '대학 축제 제휴 매장 쿠폰 서비스',
    contribution:
      '제휴 매장의 쿠폰 발급 API와 사용 내역을 관리하는 관리자 페이지를 개발했습니다.',
    result:
      '축제 사흘 동안 12개 매장에서 쿠폰 1,240장이 사용됐습니다. 매장별 정산표를 자동으로 만들어 운영진의 마감 업무도 줄였습니다.',
    motivation:
      '축제 운영진으로 일할 때 매장마다 종이 쿠폰을 따로 세느라 정산이 늦어지곤 했습니다. 직접 만든 서비스를 매장 직원들이 쓰는 모습을 보면서 구매자와 판매자 양쪽의 불편을 줄이는 일에 매력을 느꼈습니다.',
    goal: '입사 후에는 주문과 결제 데이터가 매장 정산까지 이어지는 흐름을 익히고, 판매자가 거래 내역을 쉽게 확인하는 기능을 개발하고 싶습니다.',
    edge: '마지막 쿠폰 한 장에 두 요청이 동시에 들어온 경우',
  },
  {
    role: '프론트엔드',
    tools: ['TypeScript', 'Next.js', 'Vitest'],
    team: '스토어개발팀',
    work: '상품 상세 페이지 개발과 공통 UI 컴포넌트 관리',
    project: '교내 중고거래 게시판',
    contribution: '상품 목록과 상세 페이지의 화면 개발을 담당했습니다.',
    result:
      '상세 페이지에서 돌아오면 이전 탐색 위치를 복원하도록 개선해 교내 동아리 14곳에 공개했습니다.',
    motivation:
      '중고 교재를 고르던 친구들이 상품을 비교하려고 브라우저 탭을 여러 개 띄우는 모습을 봤습니다. 구매 결정을 돕는 탐색 화면을 만들고 싶습니다.',
    goal: '여러 상품의 상세 정보를 비교하는 화면을 만들고 실제 사용자의 피드백을 바탕으로 개선해 나가고 싶습니다.',
    edge: '상세 화면을 보는 동안 목록의 상품이 사라진 경우',
  },
];

export const points = [10, 14, 18, 23, 25];
const majors = [
  '컴퓨터공학과',
  '소프트웨어학과',
  '정보시스템학과',
  '컴퓨터과학과',
];
const schools = ['한솔대학교', '해온대학교', '다온대학교', '새봄대학교'];
const companies = ['모아커머스', '마켓웨이', '하루상점', '오후마켓'];

export function sampleApplication(index: number, draws: number[]) {
  const experience = experiences[index % experiences.length];
  const levels = draws.map((x) =>
    x >= 0.96 ? 4 : x >= 0.82 ? 3 : x >= 0.45 ? 2 : x >= 0.2 ? 1 : 0,
  );
  return {
    ...experience,
    levels,
    school: schools[index % schools.length],
    major: majors[Math.floor(index / 3) % majors.length],
    company: companies[Math.floor(index / 7) % companies.length],
    graduation: index % 5 === 0 ? '2026.08 졸업' : '2027.02 졸업 예정',
    teamSize: 3 + (index % 4),
    total: levels.reduce<number>((sum, n) => sum + points[n], 0),
  };
}
export type Application = ReturnType<typeof sampleApplication> & {
  portfolio?: { before: string[]; after: string[] };
};
export function resumeSections(p: Application) {
  const [work, project, tools, motivation] = p.levels;
  const months = ['', '', '2개월', '3개월', '6개월'][work];
  const period = [
    '2026.03 – 2026.05',
    '2026.03 – 2026.06',
    '2026.07 – 2026.08',
    '2026.07 – 2026.09',
    '2026.07 – 2026.12',
  ][work];
  const stack = p.tools.slice(0, Math.min(tools + 1, 3)).join(' · ');
  const workplace =
    work >= 2
      ? p.company + ' · ' + p.team + ' 인턴'
      : work === 1
        ? '교내 개발 동아리 · ' + p.role + ' 팀원'
        : '교내 개발 동아리 · 신입 부원';
  return [
    {
      title: '직무 관련 경험',
      heading: '경력 및 대외활동',
      label: workplace,
      meta: period,
      body:
        work >= 2
          ? p.work
          : work === 1
            ? '동아리 홈페이지 개편 및 기존 서비스 유지보수'
            : '웹 서비스 개발 기초 스터디 참여',
      reason:
        work >= 2
          ? p.team + ' 인턴 ' + months + ' · ' + p.work
          : work === 1
            ? '개발 동아리에서 서비스 운영에 참여했습니다.'
            : '교내 스터디 이력이 있고 담당 업무는 미기재입니다.',
    },
    {
      title: '프로젝트 기여',
      heading: '프로젝트',
      label: p.project,
      meta: '2026.03 – 2026.06 · ' + p.teamSize + '인 팀',
      body:
        project === 0
          ? '교내 팀 프로젝트에 참여했습니다.'
          : project === 1
            ? p.role + ' 개발 팀원으로 참여했습니다.'
            : p.contribution +
              (project === 4
                ? ' ' + p.result
                : project === 3
                  ? ' 학기 말에 서비스를 배포했습니다.'
                  : ''),
      reason: [
        '참여 이력만 기재했습니다.',
        '담당 직군은 기재했지만 작업 범위가 없습니다.',
        '담당 기능을 구체적으로 기재했습니다.',
        '담당 기능과 배포 경험을 기재했습니다.',
        '담당 기능과 배포 후 성과를 수치로 제시했습니다.',
      ][project],
    },
    {
      title: '직무 기술',
      heading: '보유 기술',
      label: stack,
      meta: '',
      body: [
        '교과 과정에서 학습했습니다.',
        '개인 실습에 사용했습니다.',
        '팀 프로젝트에서 사용했습니다.',
        p.project + ' 개발에 사용했습니다.',
        p.project + ' 개발과 배포 후 유지보수에 사용했습니다.',
      ][tools],
      reason: [
        p.tools[0] + ' 학습 이력만 있습니다.',
        stack + ' 개인 실습 경험이 있습니다.',
        '팀 프로젝트에서 사용한 기술을 기재했습니다.',
        stack + ' 적용 프로젝트를 명시했습니다.',
        stack + ' 개발 및 유지보수 경험이 있습니다.',
      ][tools],
    },
    {
      title: '지원 동기',
      heading: '자기소개서',
      label: '지원 동기 및 입사 후 포부',
      meta: '',
      body: [
        p.role + ' 개발자로 성장하고 싶어 지원했습니다.',
        '학교에서 진행한 팀 프로젝트를 계기로 ' +
          p.role +
          ' 직무에 관심을 갖게 됐습니다.',
        p.motivation,
        p.motivation +
          ' 입사 후에는 ' +
          p.role +
          ' 직무에서 더 많은 사용자를 만나는 서비스를 운영하고 싶습니다.',
        p.motivation + ' ' + p.goal,
      ][motivation],
      reason: [
        '희망 직무만 기재했습니다.',
        '직무에 관심을 갖게 된 계기를 설명했습니다.',
        '경험을 지원 동기와 연결했습니다.',
        '지원 계기와 희망 직무를 설명했습니다. 입사 후 맡고 싶은 업무가 구체적이지 않습니다.',
        '경험과 지원 직무, 입사 후 맡고 싶은 업무를 연결했습니다.',
      ][motivation],
    },
  ].map((section, i) => ({ ...section, points: points[p.levels[i]] }));
}
