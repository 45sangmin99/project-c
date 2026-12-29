import {
  ENROLLMENT_DESIGN,
  SKILL_GUIDES,
  type Skill,
} from '@project-c/contracts';

// 공개된 수강신청 지문을 바탕으로 작성한 연습 예시다. 실제 응시자의 자료를 조회하지 않는다.
const ENROLLMENT = {
  설계: {
    example: ENROLLMENT_DESIGN.solution,
    check: ENROLLMENT_DESIGN.check,
  },
  결과물: {
    example:
      'README에 적힌 명령으로 빈 환경에서 서버를 실행한다. 준비 후 학생·강좌를 조회하고 신청, 내 시간표 확인, 취소를 순서대로 실행할 수 있게 요청과 응답 예시를 제공한다.',
    check:
      '1분 이내에 GET /health가 200을 반환하고 곧바로 강좌 조회가 되는지 확인한다. 취소 후 시간표에서 강좌가 사라지고 인원도 원래 값으로 돌아와야 한다.',
  },
  '리소스 활용': {
    example:
      '학생 1만 명 이상의 데이터를 코드로 생성할 때 미리 완성된 명단을 저장하지 않는다. 행마다 저장하던 방식을 일정량씩 묶어 저장하는 방식과 비교하고 준비 시간과 메모리를 기록한다.',
    check:
      '같은 규모의 데이터로 두 방식을 반복 실행해 준비 시간, 메모리, 생성된 행 수와 학사 규칙 위반 건수를 비교한다.',
  },
  이해도: {
    example:
      '마지막 한 자리를 두 요청이 동시에 읽으면 둘 다 신청할 수 있습니다. 저는 강좌를 잠근 뒤 인원을 다시 확인해 한 요청만 등록되게 했습니다. 강좌 잠금만으로는 같은 학생이 여러 강좌를 신청할 때의 학점 초과를 막지 못해 학생 단위로도 순서를 정했습니다.',
    check:
      '학생 단위의 처리를 생략하면 기존 15학점인 한 학생이 3학점짜리 두 강좌에 동시에 신청할 때 어떤 일이 생길지 직접 설명한다.',
  },
  검증: {
    example:
      '정상 신청 외에 18학점 경계, 시간표 중복, 마지막 한 자리 동시 요청을 표로 정리한다. 각 상황마다 예상 응답과 DB의 최종 상태를 모두 적는다.',
    check:
      '잔여 한 자리에 자격 있는 학생 100명이 동시에 요청하면 성공 한 건, 신규 등록 한 건, 잔여석 0인지 확인한다. 18학점은 허용하고 19학점은 거절하는지도 확인한다.',
  },
  소통: {
    example:
      '기획자에게 추가 질문할 수 없으므로 지문에 명시된 규칙과 직접 결정한 정책을 나눈다. 중복 신청을 거절하는 이유를 docs/REQUIREMENTS.md에 남기고 오류 응답 예시를 API 문서에 맞춘다.',
    check:
      '다른 개발자가 문서만 보고 같은 학생의 중복 요청을 재현해 예상 응답과 남은 정원을 설명할 수 있는지 확인한다.',
  },
} satisfies Record<Skill, { example: string; check: string }>;

export type ExampleContext = {
  kind: 'example';
  skill: Skill;
  question: string;
  problemId?: string;
};

export function exampleGuide({ skill, question, problemId }: ExampleContext) {
  const guide = SKILL_GUIDES[skill];
  const practice = problemId === 'musinsa' ? ENROLLMENT[skill] : guide;
  return {
    skill,
    question,
    problem: problemId === 'musinsa' ? '대학교 수강신청 시스템' : null,
    criterion: guide.criterion,
    ...(problemId === 'musinsa' && skill === '설계'
      ? {
          rationale: ENROLLMENT_DESIGN.reason,
          promptExample: ENROLLMENT_DESIGN.suggestion,
        }
      : {}),
    example: practice.example,
    check: practice.check,
    source: '연습용 가상 사례',
  };
}
