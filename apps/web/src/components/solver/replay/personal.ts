import { writtenPrompt, type AttemptReplay } from '@project-c/contracts';

export function personalReplay(
  id: string,
  r: AttemptReplay,
  text: string | null,
  isTrial = false,
) {
  const { feedback, scores, next } = r.grade;
  const turnReview = !!(r.turnReview || r.office) && !isTrial;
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
      mark: turnReview ? '…' : (note?.mark ?? ''),
      title: note?.title ?? '',
      review: note?.review ?? '',
      pendingVerdict: turnReview,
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
    turnReview,
    isTrial,
    exit:
      '/problems/' +
      r.problemId +
      (isTrial ? '/solve?trial=' : '/solve?attempt=') +
      id,
    icon,
    scores,
    partial: r.partial,
    steps: [
      ...steps,
      ...(r.interviews?.length
        ? r.interviews.map(({ question, answer }, answerIndex) => ({
            question,
            prompt: answer,
            answerIndex,
            evidence,
            mark: turnReview ? '…' : '',
            pendingVerdict: turnReview,
            title: '',
            review: '',
            retry: null,
          }))
        : [last]),
    ],
    trees: { submitted: { [r.file]: 'submitted' } },
    blobs: { submitted: text ?? '제출 파일을 불러오지 못했어요.' },
  };
}
