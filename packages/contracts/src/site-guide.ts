/** 이용 가이드 화면과 도우미가 함께 쓰는 안내. */
export const SITE_GUIDES = [
  {
    page: 'problems',
    title: '문제 고르기',
    href: '/problems',
    description:
      '직무나 제한 시간으로 문제를 찾아보세요. 시작하기 전에 고객의 요청과 받은 자료, 제출할 파일을 확인하세요.',
  },
  {
    page: 'connections',
    title: 'AI 도구 연결하기',
    href: '/connections',
    description:
      '개인 작업 환경이 배정됐다면 사용할 도구의 계정 연결을 누르고 터미널 안내를 따라 로그인하세요.',
  },
  {
    page: 'activity',
    title: '풀이와 결과 확인하기',
    href: '/activity',
    description:
      '작업 공간에서 결과물을 검토한 뒤 제출하세요. 내 활동에서 풀던 문제를 이어서 풀거나 완료한 응시의 리포트를 열 수 있어요.',
  },
  {
    page: 'community',
    title: '커뮤니티 이용하기',
    href: '/community',
    description:
      '관련 문제를 선택해 글을 찾거나 글쓰기를 눌러 질문과 풀이를 남겨 보세요. 숨은 조건이 포함된 글은 문제를 제출한 뒤에 열립니다.',
  },
  {
    page: 'author',
    title: '문제 출제하기',
    href: '/author',
    description:
      '새 문제 만들기에서 의뢰 내용과 조건, 자료를 작성하세요. 확인하기로 빠진 항목을 점검한 뒤 공개를 신청하세요.',
  },
] as const;
