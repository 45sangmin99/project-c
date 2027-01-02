import { writtenPrompt, type AttemptReplay } from '@project-c/contracts';

// 네트워크를 기다리는 동안에도 이 장면에서 바로 해볼 수 있는 확인 방법을 보여준다.
export function turnHint(prompt: string, reply: string) {
  if (!reply.trim())
    return {
      title: '요청의 결과 확인하기',
      review:
        '저장된 답변이 없어 완료 여부를 판단하기 어려워요. 요청한 변경이 제출 파일에 남아 있는지 먼저 확인해 보세요.',
    };
  if (/테스트|검증|실행|pytest|test\b/i.test(prompt))
    return {
      title: '통과한 조건 확인하기',
      review:
        '답변에 나온 테스트 입력과 기대값을 비교해 보세요. 문서가 바뀌기 전과 후에 같은 질문을 했을 때 각각 어떤 답이 나와야 하나요?',
    };
  if (/캐시|cache|버전/i.test(prompt))
    return {
      title: '변경 범위 확인하기',
      review:
        '문서 하나를 수정한 뒤 같은 질문을 다시 보내 보세요. 바꾼 문서의 답은 갱신되고 다른 문서의 답은 재사용되나요?',
    };
  if (/오류|에러|실패|error|fail/i.test(prompt))
    return {
      title: '원인 좁히기',
      review:
        '같은 입력으로 오류를 다시 만들고 답변이 지목한 조건 하나만 바꿔 보세요. 어느 지점에서 결과가 달라지나요?',
    };
  if (/비교|대안|선택|장단점/.test(prompt))
    return {
      title: '선택 기준 세우기',
      review:
        '답변에서 두 방법의 결과가 달라지는 상황을 하나 골라 보세요. 그 상황에서 어떤 결과를 더 중요하게 볼 건가요?',
    };
  return {
    title: '요청과 결과 비교하기',
    review:
      '이번 요청에서 기대한 동작 하나를 골라 답변과 대조해 보세요. 실제로 확인한 결과와 앞으로 하겠다는 계획을 구분할 수 있나요?',
  };
}

export function personalReplay(
  id: string,
  r: AttemptReplay,
  text: string | null,
  isTrial = false,
) {
  const { feedback, scores, next } = r.grade;
  const model = (r.model || r.provider || '').toLowerCase();
  const icon = model.includes('claude')
    ? 'claude.svg'
    : model.includes('codex')
      ? 'codex.png'
      : r.provider === 'antigravity'
        ? 'antigravity.png'
        : 'raon.svg';
  const evidence = { sha: 'submitted', path: r.file };
  const sessions = new Map<string, number>();
  const steps = r.turns.map(({ prompt, reply, sessionId = 'main' }, index) => {
    if (!sessions.has(sessionId)) sessions.set(sessionId, sessions.size + 1);
    const session = sessions.get(sessionId);
    const note = r.notes.find((n) => n.turn === index + 1);
    return {
      prompt,
      session,
      staff: sessionId.startsWith('staff:'),
      replies: reply ? [reply] : undefined,
      evidence,
      promptHighlight: note?.promptHighlight,
      mark: r.office ? '…' : (note?.mark ?? String(index + 1)),
      ...(note
        ? { title: note.title, review: note.review }
        : r.office
          ? turnHint(prompt, reply)
          : { title: '풀이 전체 피드백', review: feedback.의도 }),
      pendingVerdict: !!r.office,
      gradeEvidence: r.office && note ? note.review : undefined,
      retry: note?.retry || null,
    };
  });
  const missing = r.office?.checks
    .filter((c) => c.id.startsWith('U') && !c.pass)
    .sort((a, b) => b.points - a.points)[0];
  const gaps =
    missing?.evidence.filter((e) => !e.source).map((e) => e.criterion) ?? [];
  const last = {
    zeroReasons: r.office
      ? (['의도', '인지'] as const).flatMap((axis) => {
          if (scores[axis] !== 0) return [];
          const checks = r.office!.checks.filter((c) =>
            c.id.startsWith(axis === '의도' ? 'P' : 'U'),
          );
          if (!checks.length || checks.some((c) => c.pass)) return [];
          const gaps = checks.flatMap((c) =>
            c.evidence.filter((e) => !e.source).map((e) => e.criterion),
          );
          return [{ axis, count: checks.length, gaps }];
        })
      : [],
    trace: r.office && [
      r.office.plan.reason,
      ...r.office.checks.map((c) => {
        const initial = r.office?.plan.initial.find((b) => b.id === c.id);
        return (
          c.id +
          ' ' +
          c.title +
          ' · ' +
          (c.pass ? c.points : 0) +
          '/' +
          c.points +
          '점' +
          '\n' +
          c.evidence
            .map(
              (e, i) =>
                e.criterion +
                ' — ' +
                (initial
                  ? (initial.evidence[i].source || '대화 근거 부족') + ' → '
                  : '') +
                (e.source || '근거 미확인'),
            )
            .join('\n') +
          (c.pass || c === missing ? '' : '\n' + c.tip)
        );
      }),
    ],
    prompt: r.answer,
    question: r.question ?? writtenPrompt,
    evidence,
    mark: r.office && !isTrial ? '…' : '',
    title: missing?.title ?? '서술형 피드백',
    review: gaps.length
      ? '답안에서 ' + gaps.join(', ') + '에 대한 설명을 확인하기 어려웠어요.'
      : feedback.인지,
    retry: r.office ? (gaps.length ? missing?.tip : null) : next,
  };
  return {
    attemptId: id,
    officeReview: !!r.office,
    isTrial,
    exit:
      '/problems/' +
      r.problemId +
      (isTrial ? '/solve?trial=' : '/solve?attempt=') +
      id,
    icon,
    scores,
    partial: r.partial,
    technical: r.office ? '코드 검토 · ' + feedback.기술 : feedback.기술,
    steps: [...steps, last],
    trees: { submitted: { [r.file]: 'submitted' } },
    blobs: { submitted: text ?? '제출 파일을 불러오지 못했어요.' },
  };
}
