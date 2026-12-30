// 로컬 시연 전용. 실제 응시·평가·순위로 저장하지 않는다.
const examples = [
  {
    scores: { 기술: 35, 의도: 42, 인지: 28 },
    summary:
      '신청 기능은 만들었지만 두 명이 동시에 빈자리를 확인하는 경우가 빠졌어요.',
    next: '마지막 한 자리에 두 명이 동시에 신청하는 상황을 재현해 보세요.',
    prompt: '강좌에 자리가 남아 있으면 신청하는 기능을 만들어 줘.',
    reply: '정원과 현재 인원을 비교한 뒤 자리가 있으면 신청을 저장합니다.',
    code: 'if course.enrolled < course.capacity:\n    enroll(student, course)',
    mark: '??',
    title: '둘 다 마지막 자리를 볼 수 있어요',
  },
  {
    scores: { 기술: 51, 의도: 59, 인지: 39 },
    summary:
      '두 명이 동시에 신청하는 상황을 재현하고, 강좌를 잠근 뒤 남은 자리를 확인하도록 바꿨어요.',
    next: '같은 학생이 여러 강좌에 신청할 때 학점도 확인해 보세요.',
    prompt: '한 자리에 두 명이 동시에 신청하면 한 명만 성공하도록 해 줘.',
    reply:
      '두 요청이 모두 성공하는 현상을 재현했습니다. 강좌 행을 잠근 뒤 정원을 다시 확인하도록 바꿨습니다.',
    code: 'with transaction():\n    course = lock_course(course_id)\n    if course.enrolled < course.capacity:\n        enroll(student, course)',
    mark: '!',
    title: '정원 확인과 등록을 묶었어요',
  },
  {
    scores: { 기술: 48, 의도: 68, 인지: 52 },
    summary:
      '학점 제한을 추가했지만 서로 다른 강좌를 잠그면 두 요청이 같은 학점 합계를 읽을 수 있어요.',
    next: '학생 한 명의 신청이 순서대로 처리되는지 확인해 보세요.',
    prompt: '신청 후 18학점을 넘으면 거절하고, 18학점까지는 허용해 줘.',
    reply: '강좌 잠금 안에서 현재 학점과 신청 학점의 합을 검사합니다.',
    code: 'with transaction():\n    course = lock_course(course_id)\n    if credits(student) + course.credits > 18:\n        raise CreditLimit()',
    mark: '?!',
    title: '강좌가 다르면 잠금도 달라요',
  },
  {
    scores: { 기술: 61, 의도: 72, 인지: 59 },
    summary:
      '학생을 먼저 잠그고 학점을 다시 읽도록 바꿨어요. 여러 강좌에 동시에 신청해도 앞선 신청이 반영돼요.',
    next: '여러 요청을 동시에 보내고 성공한 신청 수와 저장된 학점을 대조해 보세요.',
    prompt:
      '같은 학생의 두 신청이 섞이지 않게 해 줘. 잠금 순서를 정한 이유도 알려 줘.',
    reply:
      '학생을 먼저 잠그고 강좌를 잠급니다. 앞선 요청이 끝난 뒤 최신 학점으로 다음 신청을 검사합니다.',
    code: 'with transaction():\n    student = lock_student(student_id)\n    course = lock_course(course_id)\n    validate_credits(student, course)\n    enroll(student, course)',
    mark: '!!',
    title: '학점의 주인인 학생을 먼저 잠갔어요',
  },
];

export function previewRounds(id: string) {
  if (process.env.NODE_ENV !== 'development' || id !== 'M12') return [];
  return examples.map(({ scores, summary, next, mark }, i) => ({
    marks: [mark],
    round: i + 1,
    scores,
    summary,
    next,
    label: '연습 예시',
  }));
}

export function previewReplay(id: string, round: string) {
  if (
    process.env.NODE_ENV !== 'development' ||
    id !== 'M12' ||
    !/^[1-4]$/.test(round)
  )
    return null;
  const item = examples[Number(round) - 1];
  const path = 'registration.py';
  return {
    icon: 'codex.png',
    scores: { '연습 예시': round + '회차', ...item.scores },
    trees: { example: { [path]: 'code' } },
    blobs: { code: item.code },
    steps: [
      {
        prompt: item.prompt,
        replies: [item.reply],
        title: item.title,
        review: item.summary,
        mark: item.mark,
        retry: item.mark.includes('?') ? item.next : null,
        line: 1,
        evidence: { sha: 'example', path },
      },
    ],
  };
}
