import { writtenPrompt, type AttemptReplay } from '@project-c/contracts';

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
  const steps = r.turns.map(({ prompt, reply }, index) => {
    const note = r.notes.find((n) => n.turn === index + 1);
    return {
      prompt,
      replies: reply ? [reply] : undefined,
      evidence,
      promptHighlight: note?.promptHighlight,
      mark: note?.mark ?? String(index + 1),
      title: note?.title ?? (r.office ? '풀이 기록' : '풀이 전체 피드백'),
      review:
        note?.review ??
        (r.office
          ? '이 대화는 직접적인 채점 근거로 선택되지 않았어요.'
          : feedback.의도),
      retry: note?.retry || null,
    };
  });
  const checks =
    r.office?.checks
      .filter((c) => !c.pass)
      .sort((a, b) => b.points - a.points) ?? [];
  const missed = checks.find((c) => c.id.startsWith('T'));
  const last = {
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
          (c.pass ? '' : '\n' + c.tip)
        );
      }),
    ],
    prompt: r.answer,
    question: r.question ?? writtenPrompt,
    evidence,
    mark: '끝',
    title: '서술형 답안',
    review: r.office
      ? [feedback.인지, missed?.tip].filter(Boolean).join(' ')
      : feedback.인지,
    retry: next,
  };
  return {
    attemptId: id,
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
