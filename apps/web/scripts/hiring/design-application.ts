import { points, sampleApplication, type Application } from './application';

const cases = [
  {
    project: '결제 전 최종 금액 확인',
    team: '결제경험팀',
    work: '주문서 UI 설계와 결제 이탈 구간 분석',
    contribution:
      '할인 금액과 배송비를 따로 찾아보던 주문서에서 결제 버튼 바로 위에 금액 구성을 모았습니다.',
    result:
      '사용성 테스트에서 최종 금액을 정확히 답한 참여자가 8명 중 3명에서 7명으로 늘었습니다.',
    motivation:
      '주문 마지막 단계에서야 배송비를 발견하고 장바구니로 돌아가는 고객을 관찰했습니다. 고객이 구매 전에 필요한 정보를 제때 볼 수 있는 서비스를 만들고 싶습니다.',
    edge: '쿠폰 적용으로 무료 배송 조건이 바뀌는 경우',
    before: ['주문 상품', '상품 금액   38,000원', '배송 정보 보기', '다음'],
    after: [
      '결제 금액',
      '상품 금액   38,000원',
      '배송비   +3,000원',
      '41,000원 결제하기',
    ],
  },
  {
    project: '전시 예약 시간 선택',
    team: '예약서비스팀',
    work: '모바일 예약 흐름 설계 및 관람객 인터뷰',
    contribution:
      '시간을 선택한 뒤에야 매진을 알 수 있던 화면을 바꿔, 각 회차 옆에 남은 좌석을 표시했습니다.',
    result:
      '6명이 참여한 테스트에서 좌석 부족으로 시간을 다시 선택한 사람이 5명에서 1명으로 줄었습니다.',
    motivation:
      '친구들과 전시를 예약하다가 마지막 단계에서 인원이 맞지 않아 여러 번 처음으로 돌아갔습니다. 고객이 선택을 바꾸는 이유를 관찰하고 불필요한 단계를 줄이고 싶습니다.',
    edge: '여러 명이 동시에 마지막 좌석을 고르는 경우',
    before: ['관람 시간', '14:00', '16:00', '잔여석 조회'],
    after: [
      '관람 시간 · 2명',
      '14:00　매진',
      '16:00　4석 남음',
      '16:00 예약하기',
    ],
  },
  {
    project: '온라인 스토어 교환 신청',
    team: '구매후경험팀',
    work: '교환 신청 화면 개선 및 고객 문의 분석',
    contribution:
      '주문 내역과 고객센터로 나뉜 교환 절차를 상품별로 묶고 교환 가능한 기한을 함께 표시했습니다.',
    result:
      '테스트 참여자 7명의 교환 신청 소요 시간 중앙값이 96초에서 42초로 줄었습니다.',
    motivation:
      '고객센터 아르바이트를 하면서 교환 버튼을 찾기 어렵다는 문의를 자주 받았습니다. 구매가 끝난 뒤에도 이용자가 스스로 문제를 해결할 수 있는 화면을 설계하고 싶습니다.',
    edge: '한 주문에 교환 가능한 상품과 불가능한 상품이 섞인 경우',
    before: ['주문 상세', '코튼 셔츠 · M', '배송 완료', '고객센터 문의'],
    after: [
      '코튼 셔츠 · M',
      '배송 완료',
      '12월 31일까지 교환 가능',
      '교환 신청하기',
    ],
  },
];

export function designApplication(index: number, draws: number[]): Application {
  const base = sampleApplication(index, draws);
  const item = cases[index % cases.length];
  return {
    ...base,
    ...item,
    role: '프로덕트 디자인',
    major: [
      '시각디자인학과',
      '산업디자인학과',
      '디지털미디어학과',
      'UX디자인학과',
    ][index % 4],
    tools: ['Figma', 'FigJam', index % 2 ? 'ProtoPie' : 'Maze'],
    goal: '기획자와 개발자에게 시안을 공유하고, 출시 이후의 이용 기록까지 살펴보며 다음 개선점을 찾겠습니다.',
    portfolio: { before: item.before, after: item.after },
  };
}
export function designSections(p: Application) {
  const [work, project, tools, motivation] = p.levels;
  const months = ['', '', '2개월', '3개월', '6개월'][work];
  const stack = p.tools.slice(0, Math.min(tools + 1, 3)).join(' · ');
  return [
    {
      title: '디자인 경험',
      heading: '경력 및 대외활동',
      label:
        work >= 2
          ? p.company + ' · ' + p.team + ' 인턴'
          : '교내 UX 디자인 동아리',
      meta:
        work >= 2
          ? '2026.07 – 2026.' + ['', '', '08', '09', '12'][work]
          : '2026.03 – 2026.06',
      body:
        work >= 2
          ? p.work
          : work
            ? '교내 서비스 개편 워크숍 기획'
            : '사용자 조사 스터디 참여',
      reason:
        work >= 2
          ? p.team + ' 인턴 ' + months + ' · ' + p.work
          : work
            ? '워크숍 기획 경험이 있습니다.'
            : '스터디 참여 이력만 있습니다.',
    },
    {
      title: '포트폴리오',
      heading: '포트폴리오',
      label: p.project,
      meta: '2026.03 – 2026.06 · ' + p.teamSize + '인 팀',
      body:
        (project < 2 ? '팀의 서비스 개선 시안입니다.' : p.contribution) +
        (project === 4
          ? ' ' + p.result
          : project === 3
            ? ' 사용자 인터뷰에서 나온 불편을 바탕으로 프로토타입을 만들었습니다.'
            : ''),
      reason: [
        '개인 기여 범위가 빠져 있습니다.',
        '개선 전후 화면을 제출했습니다.',
        '담당한 디자인 범위를 기재했습니다.',
        '프로토타입과 사용자 조사 내용을 제출했습니다.',
        '시안과 사용성 테스트 결과를 함께 제시했습니다.',
      ][project],
    },
    {
      title: '디자인 도구',
      heading: '사용 도구',
      label: stack,
      meta: '',
      body: [
        '교과 과정에서 학습했습니다.',
        '개인 실습에 사용했습니다.',
        '팀 과제에서 사용했습니다.',
        '화면 설계와 프로토타입 제작을 담당했습니다.',
        '공통 컴포넌트를 만들고 프로토타입으로 사용성 테스트를 진행했습니다.',
      ][tools],
      reason:
        stack +
        [
          ' 학습 이력',
          ' 실습 경험',
          ' 팀 과제 경험',
          ' 프로토타입 제작 경험',
          ' 설계와 사용성 테스트 경험',
        ][tools],
    },
    {
      title: '지원 동기',
      heading: '자기소개서',
      label: '지원 동기 및 입사 후 포부',
      meta: '',
      body:
        motivation < 2
          ? '교내 팀 프로젝트에서 사용자에게 시안을 보여 주고 피드백을 받아 화면을 바꾸는 과정이 좋아 프로덕트 디자인 직무에 지원했습니다.'
          : p.motivation + (motivation === 4 ? ' ' + p.goal : ''),
      reason:
        motivation < 2
          ? '직무에 관심을 갖게 된 계기를 기재했습니다.'
          : motivation === 4
            ? '지원 계기와 입사 후 계획을 연결했습니다.'
            : '사용자 경험과 지원 동기를 연결했습니다.',
    },
  ].map((section, i) => ({ ...section, points: points[p.levels[i]] }));
}
