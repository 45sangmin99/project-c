import { type Problem } from './catalog';
import { type Setup, DEFAULT_SETUP } from './session';

export const SKILLS = [
  {
    name: '코드 리뷰',
    description: '변경한 코드의 조건과 예외 처리를 점검합니다.',
  },
  {
    name: '테스트 설계',
    description: '경계값과 반례를 기준으로 테스트를 설계합니다.',
  },
  {
    name: '요구사항 정리',
    description: '문제의 목표, 제약, 제출물을 항목별로 정리합니다.',
  },
];
export const TOOLS = ['파일 읽기', '파일 편집', '테스트 실행'];
export const PRESETS: Record<string, Setup> = {
  기본: DEFAULT_SETUP,
  '코드 검토': {
    skills: ['코드 리뷰'],
    mode: '읽기 전용',
    tools: ['파일 읽기'],
  },
  '구현과 테스트': {
    skills: ['테스트 설계'],
    mode: '단계별 승인',
    tools: [...TOOLS],
  },
};
export function getConflict(problem: Problem, setup: Setup): string {
  if (
    setup.mode === '읽기 전용' &&
    setup.tools.some((tool) => tool !== '파일 읽기')
  ) {
    return '읽기 전용에서는 파일 편집과 테스트 실행을 해제하세요.';
  }
  if (problem.type !== '코테' && setup.tools.includes('테스트 실행')) {
    return '테스트 실행은 코테 문제에서만 사용할 수 있습니다.';
  }
  if (problem.type !== '코테' && setup.skills.includes('테스트 설계')) {
    return '테스트 설계 Skill은 코테 문제에서만 사용할 수 있습니다.';
  }
  if (!setup.tools.includes('파일 읽기')) {
    return 'Agent가 작업하려면 파일 읽기를 허용하세요.';
  }
  return '';
}
export function summarizeSetup(setup: Setup): string {
  return [setup.mode, ...setup.tools, ...setup.skills].join(' · ');
}
